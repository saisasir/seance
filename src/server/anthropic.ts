import "server-only";
import { z } from "zod";
import type { FetchFn } from "./github";

export const MAX_TOKENS = 1200;
export const TEMPERATURE = 0.3;
export const AI_TIMEOUT_MS = 30_000;

/** "daily_limit" means Séance refused to send the request, because today's AI budget is used up. */
export type AnthropicFailure = "missing_key" | "network" | "timeout" | "http" | "bad_response" | "refusal" | "daily_limit";

export class AnthropicError extends Error {
  readonly reason: AnthropicFailure;
  /** HTTP status, if there was a response. */
  readonly status: number | null;
  /** Anthropic's error type (for example "not_found_error"), never its message. */
  readonly detail: string | null;
  /** True when the provider's error message was about billing. The message itself is never kept. */
  readonly billing: boolean;

  constructor(
    reason: AnthropicFailure,
    status: number | null = null,
    detail: string | null = null,
    options?: { cause?: unknown; billing?: boolean },
  ) {
    super(`Anthropic request failed: ${reason}${status === null ? "" : ` (HTTP ${status})`}`, options);
    this.name = "AnthropicError";
    this.reason = reason;
    this.status = status;
    this.detail = detail;
    this.billing = options?.billing ?? false;
  }
}

/**
 * Billing problems often arrive as a plain 400 ("Your credit balance is too low"). This fixed pattern is the only
 * thing ever checked against a provider's error message, and only the yes or no answer is kept.
 */
export const BILLING_MESSAGE = /credit balance|billing/i;

export function mentionsBilling(message: string | undefined): boolean {
  return typeof message === "string" && BILLING_MESSAGE.test(message);
}

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Completion = { text: string; stopReason: string | null };
/** `maxTokens` defaults to MAX_TOKENS, which fits the autopsy. The recovery plan is longer and asks for more. */
/** `timeoutMs` replaces the client's own timeout for this request. The recovery plan reply is long and asks for more. */
export type AnthropicClient = { complete(req: { system: string; messages: ChatMessage[]; maxTokens?: number; timeoutMs?: number }): Promise<Completion> };

/** Every Anthropic request, retries included, first takes one use from the daily budget. */
export function withDailyCap(client: AnthropicClient, cap: { tryConsume(): boolean }): AnthropicClient {
  return {
    complete(req) {
      if (!cap.tryConsume()) return Promise.reject(new AnthropicError("daily_limit"));
      return client.complete(req);
    },
  };
}

const SAMPLING_MODELS = /^claude-(?:3|instant|(?:opus|sonnet|haiku)-4(?:-[0-6])?(?:-\d{8})?$)/;

/**
 * Per-model request options. Anthropic's docs say Claude 4.7-and-later models return 400 for any
 * non-default temperature, and Claude Haiku 5.x thinks by default, with thinking counted toward max_tokens.
 */
export function modelOptions(model: string): Record<string, unknown> {
  if (SAMPLING_MODELS.test(model)) return { temperature: TEMPERATURE };
  if (/^claude-haiku-5/.test(model)) return { thinking: { type: "disabled" } };
  return {};
}

const responseSchema = z.object({
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  stop_reason: z.string().nullable(),
});

/** The message is read only to test it against BILLING_MESSAGE, then dropped. */
const errorBodySchema = z.object({ error: z.object({ type: z.string().max(100), message: z.string().optional() }) });

export type AnthropicClientOptions = {
  fetch: FetchFn;
  apiKey: string | undefined;
  model: string;
  timeoutMs?: number;
  baseUrl?: string;
};

export function createAnthropicClient(options: AnthropicClientOptions): AnthropicClient {
  const { fetch: fetchFn, apiKey, model, timeoutMs = AI_TIMEOUT_MS, baseUrl = "https://api.anthropic.com" } = options;

  return {
    async complete({ system, messages, maxTokens = MAX_TOKENS, timeoutMs: requestTimeoutMs }) {
      if (!apiKey) throw new AnthropicError("missing_key");

      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/v1/messages`, {
          method: "POST",
          headers: {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify({ model, max_tokens: maxTokens, system, messages, ...modelOptions(model) }),
          signal: AbortSignal.timeout(requestTimeoutMs ?? timeoutMs),
          cache: "no-store",
        });
      } catch (cause) {
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        throw new AnthropicError(timedOut ? "timeout" : "network", null, null, { cause });
      }

      if (!res.ok) {
        const body: unknown = await res.json().catch((e: unknown) => {
          // An unreadable error body only loses the error type, so keep going with null.
          if (e instanceof Error) return null;
          throw e;
        });
        const parsed = errorBodySchema.safeParse(body);
        throw new AnthropicError("http", res.status, parsed.success ? parsed.data.error.type : null, {
          billing: parsed.success && mentionsBilling(parsed.data.error.message),
        });
      }

      let body: unknown;
      try {
        body = await res.json();
      } catch (cause) {
        const timedOut = cause instanceof Error && cause.name === "TimeoutError";
        throw new AnthropicError(timedOut ? "timeout" : "bad_response", res.status, null, { cause });
      }
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success) throw new AnthropicError("bad_response", res.status, null, { cause: parsed.error });
      if (parsed.data.stop_reason === "refusal") throw new AnthropicError("refusal", res.status);

      const text = parsed.data.content
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("");
      return { text, stopReason: parsed.data.stop_reason };
    },
  };
}
