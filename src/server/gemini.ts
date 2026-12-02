import "server-only";
import { z } from "zod";
import { AI_TIMEOUT_MS, AnthropicError, MAX_TOKENS, mentionsBilling, TEMPERATURE, type AnthropicClient } from "./anthropic";
import type { FetchFn } from "./github";

/**
 * Google's Gemini API through its OpenAI-compatible endpoint. A key from Google AI Studio is enough for the free tier.
 * It implements the same AnthropicClient interface and reports the same AnthropicError reasons, so the autopsy
 * generator and its tests don't change. The error class keeps its name for that reason.
 */
export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

const responseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }), finish_reason: z.string().nullable() }))
    .min(1),
});

/**
 * Google error bodies carry a status word such as RESOURCE_EXHAUSTED. The message is read only to test it against
 * BILLING_MESSAGE, and is never kept.
 */
const errorBodySchema = z.object({ error: z.object({ status: z.string().max(100).optional(), message: z.string().optional() }) });

export type GeminiClientOptions = {
  fetch: FetchFn;
  apiKey: string | undefined;
  model: string;
  timeoutMs?: number;
  baseUrl?: string;
};

export function createGeminiClient(options: GeminiClientOptions): AnthropicClient {
  const { fetch: fetchFn, apiKey, model, timeoutMs = AI_TIMEOUT_MS, baseUrl = GEMINI_BASE_URL } = options;

  return {
    async complete({ system, messages, maxTokens = MAX_TOKENS, timeoutMs: requestTimeoutMs }) {
      if (!apiKey) throw new AnthropicError("missing_key");

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/v1beta/openai/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({
            model,
            messages: [{ role: "system", content: system }, ...messages],
            temperature: TEMPERATURE,
            max_tokens: maxTokens,
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(requestTimeoutMs ?? timeoutMs),
          cache: "no-store",
        });
      } catch (cause) {
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        throw new AnthropicError(timedOut ? "timeout" : "network", null, null, { cause });
      }

      if (!res.ok) {
        const errorJson: unknown = await res.json().catch(() => null);
        const parsed = errorBodySchema.safeParse(errorJson);
        throw new AnthropicError("http", res.status, parsed.success ? (parsed.data.error.status ?? null) : null, {
          billing: parsed.success && mentionsBilling(parsed.data.error.message),
        });
      }

      let json: unknown;
      try {
        json = await res.json();
      } catch (cause) {
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        throw new AnthropicError(timedOut ? "timeout" : "bad_response", res.status, null, { cause });
      }
      const parsed = responseSchema.safeParse(json);
      if (!parsed.success) throw new AnthropicError("bad_response", res.status, null, { cause: parsed.error });

      const choice = parsed.data.choices[0];
      if (!choice) throw new AnthropicError("bad_response", res.status);
      if (choice.finish_reason === "content_filter") throw new AnthropicError("refusal", res.status);

      return {
        text: choice.message.content ?? "",
        // Gemini says "length" for a cut-off reply. The generator looks for "max_tokens" to add its retry note.
        stopReason: choice.finish_reason === "length" ? "max_tokens" : choice.finish_reason,
      };
    },
  };
}
