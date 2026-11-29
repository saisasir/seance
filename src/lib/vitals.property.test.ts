import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { commitsPerYear } from "./vitals";

const date = fc.date({ min: new Date("1990-01-01T00:00:00Z"), max: new Date("2100-12-31T23:59:59Z"), noInvalidDate: true });

describe("P8: commitsPerYear shape", () => {
  it("always has 5 consecutive years ending at now's UTC year, with non-negative integer counts", () => {
    fc.assert(
      fc.property(fc.array(date, { maxLength: 200 }), date, (dates, now) => {
        const years = commitsPerYear(dates, now);
        expect(years).toHaveLength(5);
        years.forEach((y, i) => {
          expect(y.year).toBe(now.getUTCFullYear() - 4 + i);
          expect(Number.isInteger(y.commits)).toBe(true);
          expect(y.commits).toBeGreaterThanOrEqual(0);
        });
        expect(years.reduce((sum, y) => sum + y.commits, 0)).toBeLessThanOrEqual(dates.length);
      }),
    );
  });
});
