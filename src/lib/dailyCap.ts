import type { Clock } from "./ttlCache";

const DAY_MS = 86_400_000;

/** Days since 1970-01-01 in UTC. Each UTC calendar day has one number. */
export const utcDay = (ms: number) => Math.floor(ms / DAY_MS);

/**
 * Allows at most `limit` uses per UTC calendar day. In memory, so each server instance counts on its own.
 * A clock that jumps back to an earlier day is refused, so no day can ever go over the limit.
 */
export class DailyCounter {
  private day: number;
  private used = 0;

  constructor(
    readonly limit: number,
    private readonly now: Clock = Date.now,
  ) {
    this.day = utcDay(now());
  }

  private roll(today: number): void {
    if (today > this.day) {
      this.day = today;
      this.used = 0;
    }
  }

  /** Counts one use and returns true, or returns false when today's limit is used up. */
  tryConsume(): boolean {
    const today = utcDay(this.now());
    this.roll(today);
    if (today < this.day || this.used >= this.limit) return false;
    this.used += 1;
    return true;
  }

  /** True when no use is left today. Doesn't count a use. */
  exhausted(): boolean {
    const today = utcDay(this.now());
    this.roll(today);
    return today < this.day || this.used >= this.limit;
  }

  secondsUntilReset(): number {
    const t = this.now();
    return Math.max(1, Math.ceil(((utcDay(t) + 1) * DAY_MS - t) / 1000));
  }
}
