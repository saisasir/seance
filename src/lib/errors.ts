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

export function messageFor(code: ErrorCode, reason?: UrlRejectReason): string {
  if (code === "INVALID_URL") return URL_MESSAGES[reason ?? "NOT_GITHUB"];
  return MESSAGES[code];
}

/** A failure the API can report to the user. */
export class EngineError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly reason: UrlRejectReason | undefined;
  /** Sent as the Retry-After header, when the client should wait before asking again. */
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ErrorCode, reason?: UrlRejectReason, options: { retryAfterSeconds?: number } = {}) {
    super(messageFor(code, reason));
    this.name = "EngineError";
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.reason = reason;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  toJSON(): { error: { code: ErrorCode; message: string } } {
    return { error: { code: this.code, message: this.message } };
  }
}
