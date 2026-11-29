export const ERROR_CODES = [
  "INVALID_REQUEST",
  "INVALID_URL",
  "REPO_NOT_FOUND",
  "RATE_LIMITED",
  "GITHUB_RATE_LIMITED",
  "NETWORK_ERROR",
  "UPSTREAM_ERROR",
  "AI_FAILED",
  "DAILY_LIMIT",
  "INTERNAL_ERROR",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type UrlRejectReason = "NOT_GITHUB" | "MISSING_PARTS" | "UNSAFE_CHARACTERS";

/**
 * Why the AI step failed, for any provider. The public code stays AI_FAILED. Only this word leaves the server:
 * never the provider's message, a key, or a request body. See .kiro/specs/signal-depth, Group 5.
 */
export const AI_FAILURE_REASONS = ["KEY_MISSING", "QUOTA", "BILLING", "TIMEOUT", "BAD_ANSWER", "REFUSED"] as const;
export type AiFailureReason = (typeof AI_FAILURE_REASONS)[number];

// Coroner voice: what happened, then what to do. Mirrors AI_REASON_COPY in copy.ts.
const AI_MESSAGES: Record<AiFailureReason, string> = {
  KEY_MISSING: "The coroner has no key to the AI service. The site owner must add the key.",
  QUOTA: "The AI service is out of breath for now. Wait a few minutes, then try again.",
  BILLING: "The AI service refused because of a billing problem. The site owner must check the billing account.",
  TIMEOUT: "The AI service fell asleep mid-sentence. Try again.",
  BAD_ANSWER: "The coroner's notes came back unreadable. Try again, or pick another repository.",
  REFUSED: "The AI service declined this case. Try again, or pick another repository.",
};

export const HTTP_STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  INVALID_URL: 400,
  REPO_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  GITHUB_RATE_LIMITED: 503,
  NETWORK_ERROR: 502,
  UPSTREAM_ERROR: 502,
  AI_FAILED: 502,
  DAILY_LIMIT: 503,
  INTERNAL_ERROR: 500,
};

// Coroner voice: say what happened, then what to do next. See .kiro/steering/voice.md.
const MESSAGES: Record<Exclude<ErrorCode, "INVALID_URL">, string> = {
  INVALID_REQUEST: 'That request arrived in pieces. Send JSON with a "url" field and try again.',
  REPO_NOT_FOUND: "No body found at that address. Check the URL and try again.",
  RATE_LIMITED: "The spirits are overwhelmed. Wait a minute and ring again.",
  GITHUB_RATE_LIMITED: "GitHub's records office has shut its doors for now. Wait a few minutes and try again.",
  NETWORK_ERROR: "The line to GitHub's graveyard went dead. Try again in a moment.",
  UPSTREAM_ERROR: "GitHub sent back a garbled message from beyond. Try again in a few minutes.",
  AI_FAILED: "The coroner's notes came back unreadable. Try again in a minute.",
  DAILY_LIMIT: "The coroner has gone home for the night. Come back tomorrow.",
  INTERNAL_ERROR: "Something went wrong in the morgue. Try again, and report it if it keeps happening.",
};

const URL_MESSAGES: Record<UrlRejectReason, string> = {
  NOT_GITHUB: "We only perform autopsies on GitHub. Paste a link like https://github.com/owner/repo.",
  MISSING_PARTS: "That address is missing an owner or a repo. Use https://github.com/owner/repo.",
  UNSAFE_CHARACTERS: "That URL has characters we won't touch. Paste a plain github.com repository link.",
};

export function messageFor(code: ErrorCode, reason?: UrlRejectReason, aiReason?: AiFailureReason): string {
  if (code === "INVALID_URL") return URL_MESSAGES[reason ?? "NOT_GITHUB"];
  if (code === "AI_FAILED" && aiReason) return AI_MESSAGES[aiReason];
  return MESSAGES[code];
}

/** A failure the API can report to the user. */
export class EngineError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly reason: UrlRejectReason | undefined;
  /** Why the AI failed, for AI_FAILED. Sent to the client as `reason`. */
  readonly aiReason: AiFailureReason | undefined;
  /** Sent as the Retry-After header, when the client should wait before asking again. */
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ErrorCode, reason?: UrlRejectReason, options: { retryAfterSeconds?: number; aiReason?: AiFailureReason } = {}) {
    const aiReason = code === "AI_FAILED" ? options.aiReason : undefined;
    super(messageFor(code, reason, aiReason));
    this.name = "EngineError";
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.reason = reason;
    this.aiReason = aiReason;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  toJSON(): { error: { code: ErrorCode; message: string; reason?: AiFailureReason } } {
    return { error: { code: this.code, message: this.message, ...(this.aiReason && { reason: this.aiReason }) } };
  }
}
