import type { Clock } from "./ttlCache";

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

const PRUNE_THRESHOLD = 10_000;

/** Allows `limit` requests per rolling `windowMs` for each key. */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
  ) {}

  check(key: string): RateLimitDecision {
    const t = this.now();
    if (this.hits.size > PRUNE_THRESHOLD) this.prune(t);

    const recent = (this.hits.get(key) ?? []).filter((ts) => t - ts < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? t;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - t) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(t);
    this.hits.set(key, recent);
    return { allowed: true };
  }

  private prune(t: number): void {
    for (const [key, stamps] of this.hits) {
      if (stamps.every((ts) => t - ts >= this.windowMs)) this.hits.delete(key);
    }
  }
}
