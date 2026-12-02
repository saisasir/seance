import "server-only";
import type { EcosystemReport } from "@/lib/ecosystem";
import { buildCatalogue } from "@/lib/evidence";
import { EngineError } from "@/lib/errors";
import { checkPlan, parsePlanText, planReportSchema, SCHEMA_VERSION, type PlanReport } from "@/lib/recoveryPlan";
import { buildPlanPrompt, buildPlanRetryMessage } from "@/lib/recoveryPrompt";
import type { Report } from "@/lib/report";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import { aiFailureReason } from "./aiFailure";
import { AnthropicError, type AnthropicClient, type ChatMessage } from "./anthropic";
import type { CommunityService } from "./communityService";
import type { VitalsService } from "./vitalsService";

// The recovery plan: one AI call (two with a retry), then checks in code. See .kiro/specs/recovery-architect.

/**
 * The plan is longer than an autopsy, so it asks for more room than the default. A plan that is full to the prompt's
 * own limits is about 8,300 tokens at a pessimistic 3 characters a token (see recoveryPlanSize.test.ts), and a typical one about 3,000.
 */
export const PLAN_MAX_TOKENS = 10_000;
/** The reply is long, so the plan call waits longer than the autopsy's 30 seconds. */
export const PLAN_TIMEOUT_MS = 60_000;
const ATTEMPTS = 2;

type Log = (message: string) => void;
type PlanResult = Result<PlanReport, EngineError>;

export type PlanService = { getPlan(url: string): Promise<PlanResult> };

export type PlanServiceDeps = {
  vitals: VitalsService;
  community: CommunityService;
  /** The autopsy report cache, read only. A plan never starts an autopsy, so it never costs a second AI call. */
  reports: Pick<TtlCache<Report>, "get">;
  /**
   * The ecosystem record cache, read only. A plan never starts the registry requests: when the record is not cached,
   * the evidence says the registry facts are unknown.
   */
  ecosystem?: Pick<TtlCache<EcosystemReport>, "get">;
  /** Already wrapped in the daily cap, so every attempt counts against DAILY_AI_LIMIT. */
  client: AnthropicClient;
  cache: TtlCache<PlanReport>;
  dailyCap?: { exhausted(): boolean; secondsUntilReset(): number };
  now?: () => Date;
  log?: Log;
};

const NO_VALID_ACTIONS =
  "None of your actions cited an evidence ID from the list, or they mentioned pull requests that are not listed. Cite IDs exactly as written at the start of each evidence line, and mention only listed pull requests.";

/** A provider's error type is logged only when it is a plain word, so a bad reply cannot forge a log line. */
const SAFE_DETAIL = /^[a-z_]{1,50}$/;

export function createRecoveryPlanService(deps: PlanServiceDeps): PlanService {
  const { vitals, community, reports, ecosystem, client, cache, dailyCap, now = () => new Date(), log = console.error } = deps;

  /** One request per repository at a time. A second caller for the same repository waits for the first one's answer. */
  const pending = new Map<string, Promise<PlanResult>>();

  const dailyLimit = () => new EngineError("DAILY_LIMIT", undefined, { retryAfterSeconds: dailyCap?.secondsUntilReset() ?? 3600 });

  async function build(url: string, key: string): Promise<PlanResult> {
    // Checked before GitHub, so a capped request costs no GitHub quota.
    if (dailyCap?.exhausted()) return err(dailyLimit());

    const v = await vitals.getVitals(url);
    if (!v.ok) return v;

    // The community section is optional evidence. When it fails, the plan says so: the catalogue then holds an
    // "unknown" entry for it, so no one can read the gap as "nothing is waiting".
    const c = await community.getCommunity(url);
    if (!c.ok) log(`plan: community evidence unavailable code=${c.error.code}`);

    const catalogue = buildCatalogue({
      vitals: v.value,
      community: c.ok ? c.value : null,
      alternatives: reports.get(key)?.autopsy?.modernAlternatives ?? null,
      ecosystem: ecosystem?.get(key) ?? null,
    });

    const prompt = buildPlanPrompt(catalogue);
    const messages: ChatMessage[] = [{ role: "user", content: prompt.user }];

    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      let reply;
      try {
        reply = await client.complete({ system: prompt.system, messages, maxTokens: PLAN_MAX_TOKENS, timeoutMs: PLAN_TIMEOUT_MS });
      } catch (e) {
        if (!(e instanceof AnthropicError)) throw e;
        if (e.reason === "daily_limit") {
          log(`plan: AI daily_limit attempt=${attempt}`);
          return err(dailyLimit());
        }
        const aiReason = aiFailureReason(e);
        const detail = e.detail !== null && SAFE_DETAIL.test(e.detail) ? e.detail : "none";
        // Safe fields only: our reason word, the HTTP status, and the provider's error type if it is a plain word.
        log(`plan: AI ${e.reason} reason=${aiReason} status=${e.status ?? "none"} type=${detail} attempt=${attempt}`);
        return err(new EngineError("AI_FAILED", undefined, { aiReason }));
      }

      const raw = parsePlanText(reply.text);
      let problem: string;
      if (raw.ok) {
        const checked = checkPlan(raw.value, catalogue);
        if (checked.ok) {
          const report = planReportSchema.safeParse({
            schemaVersion: SCHEMA_VERSION,
            owner: v.value.owner,
            repo: v.value.repo,
            fullName: `${v.value.owner}/${v.value.repo}`,
            generatedAt: now().toISOString(),
            plan: checked.value.plan,
            catalogue: catalogue.entries,
            removed: checked.value.removed,
            lowered: checked.value.lowered,
            capped: checked.value.capped,
          });
          if (!report.success) {
            log(`plan: final report failed validation: ${report.error.issues.map((i) => i.path.join(".")).join(", ")}`);
            return err(new EngineError("INTERNAL_ERROR"));
          }
          // Only a plan built from complete evidence is cached. When the community section failed or was partial,
          // the next request tries again, so a passing GitHub problem does not stay in the cache for ten minutes.
          if (c.ok && c.value.complete) cache.set(key, report.data);
          return ok(report.data);
        }
        problem = NO_VALID_ACTIONS;
      } else {
        problem = reply.stopReason === "max_tokens" ? `The reply was cut off at the token limit. ${raw.error}` : raw.error;
      }

      // The provider's stop reason is free text, so it is logged only when it is a plain word.
      const stop = reply.stopReason === null ? "none" : SAFE_DETAIL.test(reply.stopReason) ? reply.stopReason : "other";
      log(`plan: unusable AI output reason=BAD_ANSWER attempt=${attempt} stop=${stop}`);
      // The API rejects empty assistant turns, so send a placeholder if the reply had no text.
      messages.push(
        { role: "assistant", content: reply.text.trim() === "" ? "(empty reply)" : reply.text },
        { role: "user", content: buildPlanRetryMessage(problem) },
      );
    }
    return err(new EngineError("AI_FAILED", undefined, { aiReason: "BAD_ANSWER" }));
  }

  return {
    async getPlan(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);

      const running = pending.get(key);
      if (running) return running;

      const started = build(url, key);
      pending.set(key, started);
      try {
        return await started;
      } finally {
        pending.delete(key);
      }
    },
  };
}
