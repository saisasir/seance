import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { freshestActivity, CI_STATUSES, STATUSES } from "./status";
import { activityPoints, COMPLETE_LABEL, revivalScore, type ScoreInputs } from "./score";

const days = fc.integer({ min: 0, max: 20_000 });
const maybeDays = fc.option(days, { nil: null });
const percent = fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null });

// Was six parts with daysSinceLastRealCommit. signal-depth: seven parts, activity from the freshest date.
const inputs: fc.Arbitrary<ScoreInputs> = fc.record({
  daysSinceLastActivity: maybeDays,
  percentUnansweredIssues: percent,
  issueCloseRate: percent,
  activeForkCount: fc.integer({ min: 0, max: 100 }),
  hasLicense: fc.boolean(),
  archived: fc.boolean(),
  backlog: fc.integer({ min: 0, max: 5000 }),
  ciStatus: fc.constantFrom(...CI_STATUSES),
});

const score = (i: ScoreInputs) => revivalScore(i).score;

describe("Revival Score properties", () => {
  it("P6 (signal-depth): the score is an integer from 0 to 100 that equals the sum of its breakdown", () => {
    fc.assert(
      fc.property(inputs, fc.constantFrom(...STATUSES), (i, status) => {
        const r = revivalScore(i, status);
        expect(Number.isInteger(r.score)).toBe(true);
        expect(r.score).toBeGreaterThanOrEqual(0);
        expect(r.score).toBeLessThanOrEqual(100);
        expect(Object.values(r.breakdown).reduce((a, b) => a + b, 0)).toBe(r.score);
        for (const points of Object.values(r.breakdown)) expect(Number.isInteger(points)).toBe(true);
      }),
    );
  });

  it("P5 (signal-depth): activity points never decrease when any of the three dates becomes more recent", () => {
    fc.assert(
      fc.property(maybeDays, maybeDays, maybeDays, fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 20_000 }), (commit, release, merged, which, fresher) => {
        const before = { daysSinceLastRealCommit: commit, daysSinceLastRelease: release, daysSinceLastMergedPullRequest: merged };
        const key = (["daysSinceLastRealCommit", "daysSinceLastRelease", "daysSinceLastMergedPullRequest"] as const)[which]!;
        const old = before[key];
        // More recent: fewer days than before, or any date where there was none.
        const after = { ...before, [key]: old === null ? fresher : Math.min(old, fresher) };
        expect(activityPoints(freshestActivity(after).days)).toBeGreaterThanOrEqual(activityPoints(freshestActivity(before).days));
      }),
      { numRuns: 500 },
    );
  });

  // Found by the deliberate-bug check: the property above rarely fills a missing date with an old one, so a bug that
  // took the oldest date instead of the freshest slipped through. This one always does.
  it("P5 (signal-depth): a new date, however old, never lowers the activity points", () => {
    fc.assert(
      fc.property(days, days, fc.integer({ min: 0, max: 2 }), (existing, added, which) => {
        const keys = ["daysSinceLastRealCommit", "daysSinceLastRelease", "daysSinceLastMergedPullRequest"] as const;
        const empty = { daysSinceLastRealCommit: null, daysSinceLastRelease: null, daysSinceLastMergedPullRequest: null };
        const before = { ...empty, [keys[which]!]: existing };
        const after = { ...before, [keys[(which + 1) % 3]!]: added };
        expect(activityPoints(freshestActivity(after).days)).toBeGreaterThanOrEqual(activityPoints(freshestActivity(before).days));
      }),
      { numRuns: 500 },
    );
  });

  it("fewer days since the last activity never lowers the score", () => {
    fc.assert(
      fc.property(inputs, days, days, (i, a, b) => {
        const [fewer, more] = a <= b ? [a, b] : [b, a];
        expect(score({ ...i, daysSinceLastActivity: fewer })).toBeGreaterThanOrEqual(score({ ...i, daysSinceLastActivity: more }));
      }),
    );
  });

  // Block bodies on purpose: fast-check treats a returned `false` as failure.
  it("archiving never raises the score", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, archived: true })).toBeLessThanOrEqual(score(i));
      }),
    );
  });

  it("adding an active fork never lowers the score", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, activeForkCount: i.activeForkCount + 1 })).toBeGreaterThanOrEqual(score(i));
      }),
    );
  });

  it("removing the license never raises the score", () => {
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

  it("failing CI never scores more than unknown, and unknown never more than passing", () => {
    fc.assert(
      fc.property(inputs, (i) => {
        expect(score({ ...i, ciStatus: "failing" })).toBeLessThanOrEqual(score({ ...i, ciStatus: "unknown" }));
        expect(score({ ...i, ciStatus: "unknown" })).toBeLessThanOrEqual(score({ ...i, ciStatus: "passing" }));
      }),
    );
  });

  it("the label matches the score range, except complete projects, which always rest peacefully", () => {
    fc.assert(
      fc.property(inputs, fc.constantFrom(...STATUSES), (i, status) => {
        const { score: s, label } = revivalScore(i, status);
        const byScore = s >= 70 ? "Easy to revive" : s >= 40 ? "Hard but possible" : "Let it rest";
        expect(label).toBe(status === "complete" ? COMPLETE_LABEL : byScore);
      }),
    );
  });
});
