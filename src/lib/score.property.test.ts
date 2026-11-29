import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { COMPLETE_LABEL, revivalScore, type ScoreInputs } from "./score";
import { STATUSES } from "./status";

const days = fc.integer({ min: 0, max: 20_000 });

const inputs: fc.Arbitrary<ScoreInputs> = fc.record({
  daysSinceLastRealCommit: fc.option(days, { nil: null }),
  percentUnansweredIssues: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  activeForkCount: fc.integer({ min: 0, max: 100 }),
  hasLicense: fc.boolean(),
  archived: fc.boolean(),
  backlog: fc.integer({ min: 0, max: 5000 }),
});

const score = (i: ScoreInputs) => revivalScore(i).score;

describe("Revival Score properties", () => {
  it("P1 (core) and P5 (hardening): the score is an integer from 0 to 100 that equals the sum of its breakdown", () => {
    fc.assert(
      fc.property(inputs, fc.constantFrom(...STATUSES), (i, status) => {
        const r = revivalScore(i, status);
        expect(Number.isInteger(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(100);
        expect(Object.values(r.breakdown).reduce((a, b) => a + b, 0)).toBe(r.score);
      }),
    );
  });

  it("P2: fewer days since the last real commit never lowers the score", () => {
    fc.assert(
      fc.property(inputs, days, days, (i, a, b) => {
        const [fewer, more] = a <= b ? [a, b] : [b, a];
        expect(score({ ...i, daysSinceLastRealCommit: fewer })).toBeGreaterThanOrEqual(
          score({ ...i, daysSinceLastRealCommit: more }),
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

  it("a bigger backlog never raises the score", () => {
    fc.assert(
      fc.property(inputs, fc.integer({ min: 1, max: 100 }), (i, extra) => {
        expect(score({ ...i, backlog: i.backlog + extra })).toBeLessThanOrEqual(score(i));
      }),
    );
  });

  it("P6: the label matches the score range, except complete projects, which always rest peacefully", () => {
    fc.assert(
      fc.property(inputs, fc.constantFrom(...STATUSES), (i, status) => {
        const { score: s, label } = revivalScore(i, status);
        const byScore = s >= 70 ? "Easy to revive" : s >= 40 ? "Hard but possible" : "Let it rest";
        expect(label).toBe(status === "complete" ? COMPLETE_LABEL : byScore);
      }),
    );
  });
});
