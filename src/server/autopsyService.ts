import "server-only";
import { parseAutopsyText, type Autopsy } from "@/lib/autopsy";
import { allowedDeathDates, applyStatusRules, checkTimeOfDeath, neutralizeAutopsyDates } from "@/lib/autopsyChecks";
import { autopsyInputFrom, buildAutopsyPrompt, buildRetryMessage } from "@/lib/autopsyPrompt";
import { EngineError } from "@/lib/errors";
import { reportSchema, type Report, type ReportAutopsy } from "@/lib/report";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { SavedReports } from "@/lib/sampleReports";
import type { VitalSigns } from "@/lib/schemas";
import type { TtlCache } from "@/lib/ttlCache";
import type { AlternativesVerifier } from "./alternativesVerifier";
import { aiFailureReason } from "./aiFailure";
import { AnthropicError, type AnthropicClient, type ChatMessage } from "./anthropic";
import type { VitalsService } from "./vitalsService";

type Log = (message: string) => void;

export type AutopsyGenerator = { generate(vitals: VitalSigns): Promise<Result<Autopsy, EngineError>> };

export function createAutopsyGenerator(deps: { client: AnthropicClient; log?: Log }): AutopsyGenerator {
  const { client, log = console.error } = deps;

  return {
    async generate(vitals) {
      const prompt = buildAutopsyPrompt(autopsyInputFrom(vitals));
      const messages: ChatMessage[] = [{ role: "user", content: prompt.user }];

      for (let attempt = 1; attempt <= 2; attempt++) {
        let reply;
        try {
          reply = await client.complete({ system: prompt.system, messages });
        } catch (e) {
          if (!(e instanceof AnthropicError)) throw e;
          if (e.reason === "daily_limit") {
            log(`autopsy: AI daily_limit attempt=${attempt}`);
            return err(new EngineError("DAILY_LIMIT"));
          }
          const aiReason = aiFailureReason(e);
          // Safe fields only: our reason word, the HTTP status, and the provider's error type. Never its message.
          log(`autopsy: AI ${e.reason} reason=${aiReason} status=${e.status ?? "none"} type=${e.detail ?? "none"} attempt=${attempt}`);
          return err(new EngineError("AI_FAILED", undefined, { aiReason }));
        }

        const parsed = parseAutopsyText(reply.text);
        if (parsed.ok) return ok(parsed.value);

        const problem = reply.stopReason === "max_tokens" ? `The reply was cut off at the token limit. ${parsed.error}` : parsed.error;
        log(`autopsy: invalid AI output reason=BAD_ANSWER attempt=${attempt} stop=${reply.stopReason ?? "none"}`);
        // The API rejects empty assistant turns, so send a placeholder if the reply had no text.
        messages.push(
          { role: "assistant", content: reply.text.trim() === "" ? "(empty reply)" : reply.text },
          { role: "user", content: buildRetryMessage(problem) },
        );
      }
      return err(new EngineError("AI_FAILED", undefined, { aiReason: "BAD_ANSWER" }));
    },
  };
}

export type AutopsyReport = Report;
export type AutopsyService = { getAutopsy(url: string): Promise<Result<Report, EngineError>> };

export type DailyCap = { exhausted(): boolean; secondsUntilReset(): number };

export type AutopsyServiceDeps = {
  vitals: VitalsService;
  generator: AutopsyGenerator;
  alternatives: AlternativesVerifier;
  cache: TtlCache<Report>;
  dailyCap?: DailyCap;
  /** Saved example reports, served when a live request for one of them fails. */
  savedReports?: SavedReports;
  log?: Log;
};

export function createAutopsyService(deps: AutopsyServiceDeps): AutopsyService {
  const { vitals, generator, alternatives, cache, dailyCap, savedReports, log = console.error } = deps;

  const dailyLimit = () =>
    new EngineError("DAILY_LIMIT", undefined, { retryAfterSeconds: dailyCap?.secondsUntilReset() ?? 3600 });

  /** Code checks on the analyst's answer: verified dates, nothing broken when complete, verified alternatives. */
  async function finalize(raw: Autopsy, v: VitalSigns): Promise<ReportAutopsy> {
    const allowed = allowedDeathDates(v);
    const dated = neutralizeAutopsyDates(checkTimeOfDeath(raw, allowed), allowed);
    const checked = applyStatusRules(dated, v);
    return { ...checked, modernAlternatives: await alternatives.verify(dated.modernAlternatives) };
  }

  async function live(url: string, key: string): Promise<Result<Report, EngineError>> {
    // Checked before GitHub, so a capped request costs no GitHub quota.
    if (dailyCap?.exhausted()) return err(dailyLimit());

    const v = await vitals.getVitals(url);
    if (!v.ok) return v;

    const a = await generator.generate(v.value);
    if (!a.ok && a.error.code === "DAILY_LIMIT") return err(dailyLimit());

    if (!a.ok) {
      // An example grave has a saved report with the coroner's notes. When the AI is out of quota or down, that beats
      // a report with no notes (kiroween: a demo must not end on an empty page). It is not cached, so the next request
      // tries the AI again, and the page says it is a saved copy.
      const saved = savedReports?.get(key) ?? null;
      if (saved) {
        log(`autopsy: served saved example for ${key} after AI ${a.error.aiReason ?? "BAD_ANSWER"}`);
        return ok(saved);
      }
      // Any other repository: the numbers never depend on the AI: show the live vital signs, status, score, and evidence without the
      // coroner's notes. Not cached, so the next request tries the AI again. The VitalSigns cache still saves
      // GitHub the trip. See .kiro/specs/signal-depth, Requirement 5.3.
      const reason = a.error.aiReason ?? "BAD_ANSWER";
      return validated({ vitals: v.value, autopsy: null, aiAvailable: false, aiFailure: { reason } });
    }

    const report = validated({ vitals: v.value, autopsy: await finalize(a.value, v.value), aiAvailable: true });
    if (report.ok) cache.set(key, report.value);
    return report;
  }

  function validated(candidate: unknown): Result<Report, EngineError> {
    const report = reportSchema.safeParse(candidate);
    if (!report.success) {
      log(`autopsy: final report failed validation: ${report.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return err(new EngineError("INTERNAL_ERROR"));
    }
    return ok(report.data);
  }

  return {
    async getAutopsy(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);

      const result = await live(url, key);
      if (result.ok) return result;

      // Example graves keep working when GitHub, the AI or the daily budget fails. Saved copies are not cached, so the
      // next request tries the live path again.
      const saved = savedReports?.get(key) ?? null;
      if (saved) {
        log(`autopsy: served saved example for ${key} after ${result.error.code}`);
        return ok(saved);
      }
      return result;
    },
  };
}
