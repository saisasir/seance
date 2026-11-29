import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { revivalScore, type ScoreInputs } from "./score";

const days = fc.integer({ min: 0, max: 20_000 });

const inputs: fc.Arbitrary<ScoreInputs> = fc.record({
  daysSinceLastCommit: fc.option(days, { nil: null }),
  percentUnansweredIssues: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  activeForkCount: fc.integer({ min: 0, max: 100 }),
  hasLicense: fc.boolean(),
  archived: fc.boolean(),
});

const score = (i: ScoreInputs) => revivalScore(i).score;

describe("Revival Score properties", () => {
  it("P1: score is an integer from 0 to 100", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        const s = score(i);
        expect(Number.isInteger(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(100);
      }),
    );
  });

  it("P2: fewer days since the last commit never lowers the score", () => {
    fc.assert(
      fc.property(inputs, days, days, (i, a, b) => {
        const [fewer, more] = a <= b ? [a, b] : [b, a];
        expect(score({ ...i, daysSinceLastCommit: fewer })).toBeGreaterThanOrEqual(
          score({ ...i, daysSinceLastCommit: more }),
        );
      }),
    );
  });

  // Block bodies on purpose: fast-check treats a returned `false` as failure.
  it("P3: archiving never raises the score", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, archived: true })).toBeLessThanOrEqual(score(i));
      }),
    );
  });

  it("P4: adding an active fork never lowers the score", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, activeForkCount: i.activeForkCount + 1 })).toBeGreaterThanOrEqual(score(i));
      }),
    );
  });

  it("P5: removing the license never raises the score", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, hasLicense: false })).toBeLessThanOrEqual(score(i));
      }),
    );
  });

  it("P6: the label matches the score range", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        const { score: s, label } = revivalScore(i);
        const expected = s >= 70 ? "Easy to revive" : s >= 40 ? "Hard but possible" : "Let it rest";
        expect(label).toBe(expected);
      }),
    );
  });
});
