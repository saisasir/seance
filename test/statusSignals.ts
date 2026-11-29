import fc from "fast-check";
import { README_SIGNALS } from "../src/lib/readmeSignal";
import { OPTIONAL_SIGNALS } from "../src/lib/schemas";
import { CI_STATUSES, COMMIT_TRENDS, type StatusSignals } from "../src/lib/status";

/**
 * Status signals for a quiet repository with nothing waiting and no signal-depth evidence: no release, no merged
 * pull request, CI unknown, trend unknown, no contributors in the last year. Shared by the status tests.
 * Note: 1,000 quiet days with an unknown trend and no contributors is the long-silence decay signal.
 */
export const baseSignals: StatusSignals = {
  daysSinceLastRealCommit: 1000,
  daysSinceLastRelease: null,
  daysSinceLastMergedPullRequest: null,
  openIssueCount: 0,
  percentUnansweredIssues: null,
  issuesSampled: 0,
  openPullRequestCount: 0,
  daysSinceOldestOpenPullRequest: null,
  archived: false,
  readmeSignal: "none",
  movedTo: null,
  ciStatus: "unknown",
  daysSinceLatestCiRun: null,
  commitTrend: "unknown",
  distinctContributors12m: 0,
  issueCloseRate: null,
  hasLicense: true,
  sampleLimitHit: false,
  unavailableSignals: [],
  stars: 500,
  forks: 40,
};

const days = (max: number) => fc.option(fc.integer({ min: 0, max }), { nil: null });

/** Any combination of status signals. */
export const signalsArbitrary: fc.Arbitrary<StatusSignals> = fc.record({
  daysSinceLastRealCommit: days(10_000),
  daysSinceLastRelease: days(10_000),
  daysSinceLastMergedPullRequest: days(10_000),
  openIssueCount: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 500 })),
  percentUnansweredIssues: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  issuesSampled: fc.integer({ min: 0, max: 30 }),
  openPullRequestCount: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 100 })),
  daysSinceOldestOpenPullRequest: days(5000),
  archived: fc.boolean(),
  readmeSignal: fc.constantFrom(...README_SIGNALS),
  movedTo: fc.option(fc.constantFrom("acme/next", "x/y"), { nil: null }),
  ciStatus: fc.constantFrom(...CI_STATUSES),
  daysSinceLatestCiRun: days(5000),
  commitTrend: fc.constantFrom(...COMMIT_TRENDS),
  distinctContributors12m: fc.integer({ min: 0, max: 50 }),
  issueCloseRate: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  hasLicense: fc.boolean(),
  sampleLimitHit: fc.boolean(),
  unavailableSignals: fc.subarray([...OPTIONAL_SIGNALS]),
  stars: fc.nat(),
  forks: fc.nat(),
});

/** Signals with no activity of any kind in the last 365 days. */
export const quietSignalsArbitrary: fc.Arbitrary<StatusSignals> = fc
  .tuple(signalsArbitrary, days(10_000), days(10_000), days(10_000))
  .map(([s, a, b, c]) => ({
    ...s,
    daysSinceLastRealCommit: a === null ? null : a + 366,
    daysSinceLastRelease: b === null ? null : b + 366,
    daysSinceLastMergedPullRequest: c === null ? null : c + 366,
  }));
