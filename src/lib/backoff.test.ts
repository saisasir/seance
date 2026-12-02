import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { backoffDelayMs, parseRetryAfterMs, retryWaitMs } from "./backoff";

const OPTS = { baseMs: 300, capMs: 2000 };

describe("backoffDelayMs", () => {
  it("doubles with each failed try, with no jitter at random = 1", () => {
    expect(backoffDelayMs(1, OPTS, () => 1)).toBe(300);
    expect(backoffDelayMs(2, OPTS, () => 1)).toBe(600);
    expect(backoffDelayMs(3, OPTS, () => 1)).toBe(1200);
  });
  it("keeps half at random = 0", () => {
    expect(backoffDelayMs(1, OPTS, () => 0)).toBe(150);
  });
  it("never passes the cap", () => {
    expect(backoffDelayMs(10, OPTS, () => 1)).toBe(2000);
  });
  it("is 0 when waiting is switched off", () => {
    expect(backoffDelayMs(1, { baseMs: 0, capMs: 2000 }, () => 1)).toBe(0);
  });
  it("P1: always within [half of the capped value, the capped value] and never above the cap", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 1, max: 5000 }), fc.integer({ min: 1, max: 20000 }), fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (attempt, baseMs, capMs, r) => {
        const d = backoffDelayMs(attempt, { baseMs, capMs }, () => r);
        const full = Math.min(capMs, baseMs * 2 ** Math.min(attempt - 1, 20));
        return d <= capMs && d <= full && d >= Math.floor(full / 2);
      }),
    );
  });
  it("P2: a later try never waits less than an earlier one at the same random value", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (attempt, r) => {
        return backoffDelayMs(attempt + 1, OPTS, () => r) >= backoffDelayMs(attempt, OPTS, () => r);
      }),
    );
  });
  it("treats a random source outside [0, 1) as the nearest end", () => {
    expect(backoffDelayMs(1, OPTS, () => 5)).toBe(300);
    expect(backoffDelayMs(1, OPTS, () => -5)).toBe(150);
  });
});

describe("parseRetryAfterMs", () => {
  const NOW = Date.parse("2026-12-02T12:00:00Z");
  it("reads whole seconds", () => {
    expect(parseRetryAfterMs("2", NOW)).toBe(2000);
    expect(parseRetryAfterMs(" 0 ", NOW)).toBe(0);
  });
  it("reads an HTTP date in the future", () => {
    expect(parseRetryAfterMs("Wed, 02 Dec 2026 12:00:03 GMT", NOW)).toBe(3000);
  });
  it("gives null for a date in the past, empty, missing or garbage", () => {
    expect(parseRetryAfterMs("Wed, 02 Dec 2026 11:00:00 GMT", NOW)).toBeNull();
    expect(parseRetryAfterMs("", NOW)).toBeNull();
    expect(parseRetryAfterMs(null, NOW)).toBeNull();
    expect(parseRetryAfterMs(undefined, NOW)).toBeNull();
    expect(parseRetryAfterMs("soon", NOW)).toBeNull();
    expect(parseRetryAfterMs("-5", NOW)).toBeNull();
    expect(parseRetryAfterMs("1e9", NOW)).toBeNull();
  });
  it("P3: never throws and never returns a negative or non-finite number", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (text) => {
        const v = parseRetryAfterMs(text, NOW);
        return v === null || (Number.isFinite(v) && v >= 0);
      }),
    );
  });
});

describe("retryWaitMs", () => {
  it("uses the longer of the backoff and Retry-After", () => {
    expect(retryWaitMs(1, OPTS, () => 1, 1000)).toBe(1000);
    expect(retryWaitMs(1, OPTS, () => 1, 100)).toBe(300);
    expect(retryWaitMs(1, OPTS, () => 1, null)).toBe(300);
  });
  it("P4: never passes the cap, however long the server asks", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.integer({ min: 0, max: 10 ** 9 }), (attempt, retryAfter) => retryWaitMs(attempt, OPTS, () => 1, retryAfter) <= OPTS.capMs),
    );
  });
  it("is 0 when waiting is switched off, whatever the server asks", () => {
    expect(retryWaitMs(1, { baseMs: 0, capMs: 2000 }, () => 1, 5000)).toBe(0);
  });
});
