import "server-only";
import { parseAutopsyText, type Autopsy } from "@/lib/autopsy";
import { autopsyInputFrom, buildAutopsyPrompt, buildRetryMessage } from "@/lib/autopsyPrompt";
import { EngineError } from "@/lib/errors";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { VitalSigns } from "@/lib/schemas";
import type { TtlCache } from "@/lib/ttlCache";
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
          log(`autopsy: AI ${e.reason} status=${e.status ?? "none"} type=${e.detail ?? "none"} attempt=${attempt}`);
          return err(new EngineError("AI_FAILED"));
        }

        const parsed = parseAutopsyText(reply.text);
        if (parsed.ok) return ok(parsed.value);

        const problem = reply.stopReason === "max_tokens" ? `The reply was cut off at the token limit. ${parsed.error}` : parsed.error;
        log(`autopsy: invalid AI output attempt=${attempt} stop=${reply.stopReason ?? "none"}`);
        // The API rejects empty assistant turns, so send a placeholder if the reply had no text.
        messages.push(
          { role: "assistant", content: reply.text.trim() === "" ? "(empty reply)" : reply.text },
          { role: "user", content: buildRetryMessage(problem) },
        );
      }
      return err(new EngineError("AI_FAILED"));
    },
  };
}

export type AutopsyReport = { vitals: VitalSigns; autopsy: Autopsy };
export type AutopsyService = { getAutopsy(url: string): Promise<Result<AutopsyReport, EngineError>> };

export function createAutopsyService(deps: {
  vitals: VitalsService;
  generator: AutopsyGenerator;
  cache: TtlCache<AutopsyReport>;
}): AutopsyService {
  const { vitals, generator, cache } = deps;

  return {
    async getAutopsy(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);

      const v = await vitals.getVitals(url);
      if (!v.ok) return v;

      const a = await generator.generate(v.value);
      if (!a.ok) return a;

      const report = { vitals: v.value, autopsy: a.value };
      cache.set(key, report);
      return ok(report);
    },
  };
}
