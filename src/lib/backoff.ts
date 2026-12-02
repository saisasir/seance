// How long to wait before trying a failed request again. Pure: the caller passes the random number and the clock,
// so the tests are exact. Used by the GitHub client and the registry client (see .kiro/specs/reliability-retry).

export type BackoffOptions = {
  /** Wait before the first retry, in milliseconds. 0 turns waiting off (tests). */
  baseMs: number;
  /** No wait is ever longer than this, a server's Retry-After included. */
  capMs: number;
};

/**
 * Exponential backoff with jitter. `attempt` is the number of the try that just failed (1 for the first).
 * The wait doubles each time: base, 2 x base, 4 x base ... then is cut to `capMs`. Jitter keeps between half and
 * all of that, so many callers that failed together do not retry together. `random` returns a number in [0, 1).
 */
export function backoffDelayMs(attempt: number, options: BackoffOptions, random: () => number): number {
  const { baseMs, capMs } = options;
  if (baseMs <= 0 || capMs <= 0 || !Number.isFinite(attempt) || attempt < 1) return 0;
  const exponent = Math.min(Math.floor(attempt) - 1, 20);
  const full = Math.min(capMs, baseMs * 2 ** exponent);
  const r = Math.min(Math.max(random(), 0), 1);
  return Math.round(full * (0.5 + 0.5 * r));
}

/**
 * The `Retry-After` header as milliseconds: a whole number of seconds, or an HTTP date. Anything else, a negative
 * number or a date in the past gives null (the caller then uses its own backoff).
 */
export function parseRetryAfterMs(header: string | null | undefined, nowMs: number): number | null {
  if (header === null || header === undefined) return null;
  const text = header.trim();
  if (text === "") return null;
  if (/^\d{1,9}$/.test(text)) return Number(text) * 1000;
  const when = Date.parse(text);
  if (!Number.isFinite(when)) return null;
  const wait = when - nowMs;
  return wait > 0 ? wait : null;
}

/** The wait to use: the longer of our backoff and the server's Retry-After, never above `capMs`. */
export function retryWaitMs(attempt: number, options: BackoffOptions, random: () => number, retryAfterMs: number | null): number {
  if (options.baseMs <= 0 || options.capMs <= 0) return 0;
  const own = backoffDelayMs(attempt, options, random);
  return Math.min(options.capMs, Math.max(own, retryAfterMs ?? 0));
}
