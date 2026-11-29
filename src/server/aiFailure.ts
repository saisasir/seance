import "server-only";
import type { AiFailureReason } from "@/lib/errors";
import type { AnthropicError } from "./anthropic";

const QUOTA_STATUSES = new Set([429, 503, 529]);
const KEY_STATUSES = new Set([401, 403]);

/**
 * Maps any provider failure to exactly one safe reason. Both the Anthropic and the Google clients report
 * AnthropicError, so this covers every provider. Unknown cases become BAD_ANSWER.
 * Order matters: a 429 that mentions billing ("check your plan and billing details") is a quota problem.
 */
export function aiFailureReason(e: AnthropicError): AiFailureReason {
  switch (e.reason) {
    case "missing_key":
      return "KEY_MISSING";
    case "timeout":
    case "network":
      return "TIMEOUT";
    case "refusal":
      return "REFUSED";
    case "daily_limit":
      return "QUOTA";
    case "bad_response":
      return "BAD_ANSWER";
    case "http": {
      const status = e.status ?? 0;
      if (status === 402) return "BILLING";
      if (QUOTA_STATUSES.has(status)) return "QUOTA";
      if (e.billing) return "BILLING";
      if (KEY_STATUSES.has(status)) return "KEY_MISSING";
      return "BAD_ANSWER";
    }
    default: {
      const unreachable: never = e.reason;
      return unreachable;
    }
  }
}
