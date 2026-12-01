import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mapWithLimit } from "./concurrency";

/** Lets the other workers run, without a timer. A real timer takes about 15 ms on Windows, which makes a property run far too long. */
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

/** Runs the work and records the most calls that were ever in flight at the same time. */
async function peakOf(count: number, limit: number) {
  let running = 0;
  let peak = 0;
  const results = await mapWithLimit(Array.from({ length: count }, (_, i) => i), limit, async (n) => {
    running += 1;
    peak = Math.max(peak, running);
    await tick();
    running -= 1;
    return n * 2;
  });
  return { results, peak };
}

describe("mapWithLimit", () => {
  it("returns every result, in the order of the items", async () => {
    const { results } = await peakOf(10, 3);
    expect(results).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
  });

  it("never has more than the limit in flight, and does use the whole limit", async () => {
    const { peak } = await peakOf(12, 4);
    expect(peak).toBe(4);
  });

  it("passes the index, and works on an empty list", async () => {
    expect(await mapWithLimit(["a", "b"], 2, async (s, i) => `${s}${i}`)).toEqual(["a0", "b1"]);
    expect(await mapWithLimit([], 3, async () => 1)).toEqual([]);
  });

  it("treats a limit below 1 as 1", async () => {
    for (const limit of [0, -5, 0.4]) expect((await peakOf(5, limit)).peak).toBe(1);
  });

  it("rejects with the first error", async () => {
    await expect(mapWithLimit([1, 2, 3], 2, async (n) => (n === 2 ? Promise.reject(new RangeError("boom")) : n))).rejects.toThrow(RangeError);
  });

  it("P9: never more than the limit at once, in order, with every result, for any size and limit", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 1, max: 8 }), async (count, limit) => {
        const { results, peak } = await peakOf(count, limit);
        expect(peak).toBeLessThanOrEqual(limit);
        expect(results).toEqual(Array.from({ length: count }, (_, i) => i * 2));
      }),
      { numRuns: 40 },
    );
  });
});
