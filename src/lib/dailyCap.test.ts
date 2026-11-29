import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DailyCounter, utcDay } from "./dailyCap";

const DAY_MS = 86_400_000;
const T0 = Date.parse("2026-06-15T00:00:00Z");

const clock = (start = T0) => {
  let t = start;
  return { now: () => t, set: (ms: number) => (t = ms), advance: (ms: number) => (t += ms) };
};

describe("DailyCounter", () => {
  it("allows the limit, then refuses until the next UTC day", () => {
    const c = clock(T0 + 10 * 3600_000);
    const cap = new DailyCounter(3, c.now);
    expect([cap.tryConsume(), cap.tryConsume(), cap.tryConsume(), cap.tryConsume()]).toEqual([true, true, true, false]);
    expect(cap.exhausted()).toBe(true);

    c.set(T0 + DAY_MS - 1);
    expect(cap.tryConsume()).toBe(false);
    c.set(T0 + DAY_MS);
    expect(cap.exhausted()).toBe(false);
    expect(cap.tryConsume()).toBe(true);
  });

  it("checking does not use anything up", () => {
    const cap = new DailyCounter(1, clock().now);
    for (let i = 0; i < 5; i++) expect(cap.exhausted()).toBe(false);
    expect(cap.tryConsume()).toBe(true);
  });

  it("turns the AI off at 0", () => {
    const cap = new DailyCounter(0, clock().now);
    expect(cap.exhausted()).toBe(true);
    expect(cap.tryConsume()).toBe(false);
  });

  it("refuses a clock that jumps back to an earlier day", () => {
    const c = clock(T0 + DAY_MS);
    const cap = new DailyCounter(5, c.now);
    c.set(T0 + 100);
    expect(cap.tryConsume()).toBe(false);
  });

  it("knows how long until midnight UTC", () => {
    const c = clock(T0 + DAY_MS - 90_000);
    expect(new DailyCounter(1, c.now).secondsUntilReset()).toBe(90);
  });
});

describe("P10: never more than DAILY_AI_LIMIT calls in one UTC day", () => {
  it("holds for any limit and any sequence of call times, in any order", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 20 }),
        fc.array(fc.integer({ min: 0, max: 4 * DAY_MS }), { maxLength: 200 }),
        (limit, offsets) => {
          const c = clock();
          const cap = new DailyCounter(limit, c.now);
          const allowedPerDay = new Map<number, number>();
          for (const offset of offsets) {
            c.set(T0 + offset);
            if (cap.tryConsume()) allowedPerDay.set(utcDay(T0 + offset), (allowedPerDay.get(utcDay(T0 + offset)) ?? 0) + 1);
          }
          for (const used of allowedPerDay.values()) expect(used).toBeLessThanOrEqual(limit);
        },
      ),
    );
  });

  it("allows exactly the limit each day when time only moves forward", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 }), fc.integer({ min: 1, max: 4 }), fc.integer({ min: 0, max: 30 }), (limit, days, callsPerDay) => {
        const c = clock();
        const cap = new DailyCounter(limit, c.now);
        for (let d = 0; d < days; d++) {
          let allowed = 0;
          for (let i = 0; i < callsPerDay; i++) {
            c.set(T0 + d * DAY_MS + i * 1000);
            if (cap.tryConsume()) allowed += 1;
          }
          expect(allowed).toBe(Math.min(limit, callsPerDay));
        }
      }),
    );
  });
});
