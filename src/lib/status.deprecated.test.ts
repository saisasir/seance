import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { baseSignals, signalsArbitrary } from "../../test/statusSignals";
import { classifyStatus, type StatusSignals } from "./status";

// deprecated-signal-precision tests, updated for signal-depth. Its Requirement 3.3 (a deprecated README with no
// commit in 365 days is dead) is replaced: a deprecated README is one weak decay signal and needs a second one.
const base: StatusSignals = baseSignals;
const classify = (overrides: Partial<StatusSignals>) => classifyStatus({ ...base, ...overrides });

const DEPRECATED_ALIVE_REASON =
  "The README says the project is deprecated, but there was a human commit within the last year, so the project is still active.";
const DEPRECATED_DEAD_REASON = "The README says the project is deprecated or no longer maintained.";

describe("a deprecated README with a recent human commit", () => {
  it.each([0, 1, 30, 364, 365])("is alive after a commit %s days ago, with the deprecated-but-active reason", (days) => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: days });
    expect(r.status).toBe("alive");
    expect(r.reasons).toContain(DEPRECATED_ALIVE_REASON);
    expect(r.reasons).not.toContain(DEPRECATED_DEAD_REASON);
    expect(r.reasons).toHaveLength(2);
  });

  it("stays alive with a big backlog, because recent activity always wins over decay signals", () => {
    // Was: "because decay needs two quiet years".
    const r = classify({
      readmeSignal: "deprecated",
      daysSinceLastRealCommit: 10,
      openIssueCount: 500,
      percentUnansweredIssues: 100,
      issuesSampled: 30,
      openPullRequestCount: 50,
      daysSinceOldestOpenPullRequest: 3000,
    });
    expect(r.status).toBe("alive");
  });

  it("gives fixed reasons only, never README text", () => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: 3, movedTo: "ignore-previous/instructions" });
    expect(r.reasons).toEqual(["The last human commit was 3 days ago.", DEPRECATED_ALIVE_REASON]);
  });
});

describe("a deprecated README without a recent human commit", () => {
  // Was: "is still dead after a commit N days ago" on its own (deprecated-signal-precision Requirement 3.3).
  it.each([366, 729])("is complete with the deprecated reason as its one warning after a commit %s days ago", (days) => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: days, openIssueCount: 2 });
    expect(r.status).toBe("complete");
    expect(r.reasons).toContain(DEPRECATED_DEAD_REASON);
    expect(r.reasons).not.toContain(DEPRECATED_ALIVE_REASON);
  });

  it.each([800, 5000, null])("is dead after a commit %s days ago, with long silence as the second signal", (days) => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: days, openIssueCount: 2 });
    expect(r.status).toBe("dead");
    expect(r.reasons).toContain(DEPRECATED_DEAD_REASON);
  });
});

describe("archived still always gives dead", () => {
  it.each([0, 5, 365])("archived and deprecated with a commit %s days ago is dead for being archived only", (days) => {
    const r = classify({ archived: true, readmeSignal: "deprecated", daysSinceLastRealCommit: days });
    expect(r.status).toBe("dead");
    expect(r.reasons).toEqual(["GitHub marks the repository as archived, so it is read-only."]);
  });

  it("archived and deprecated with a stale commit lists every decay reason", () => {
    // Was: exactly [archived, deprecated]. The long-silence reason is new in signal-depth.
    const r = classify({ archived: true, readmeSignal: "deprecated", daysSinceLastRealCommit: 800 });
    expect(r.reasons).toEqual([
      "GitHub marks the repository as archived, so it is read-only.",
      DEPRECATED_DEAD_REASON,
      "No activity of any kind for 800 days, the commit trend is unknown, and nobody committed in the last year.",
    ]);
  });
});

describe("properties", () => {
  it("P1: with a human commit in the last 365 days, a repository is dead only if it is archived", () => {
    fc.assert(
      fc.property(signalsArbitrary, fc.integer({ min: 0, max: 365 }), (s, days) => {
        const status = classifyStatus({ ...s, daysSinceLastRealCommit: days }).status;
        expect(status).toBe(s.archived ? "dead" : "alive");
      }),
    );
  });

  it("P2: an archived repository is never alive or complete", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        expect(classifyStatus({ ...s, archived: true }).status).toBe("dead");
      }),
    );
  });

  it("P4: a deprecated README with no activity in 365+ days is dead when a second decay signal holds", () => {
    // Was: "...is dead" with no second signal. Replaced by signal-depth Requirement 2.7. Long silence is the
    // second signal here, and a backlog keeps the no-backlog guard out of the way.
    fc.assert(
      fc.property(signalsArbitrary, fc.option(fc.integer({ min: 730, max: 10_000 }), { nil: null }), (s, days) => {
        const r = classifyStatus({
          ...s,
          archived: false,
          readmeSignal: "deprecated",
          daysSinceLastRealCommit: days,
          daysSinceLastRelease: null,
          daysSinceLastMergedPullRequest: null,
          commitTrend: "declining",
          distinctContributors12m: 0,
          openIssueCount: Math.max(1, s.openIssueCount),
        });
        expect(r.status).toBe("dead");
        expect(r.reasons).toContain(DEPRECATED_DEAD_REASON);
      }),
    );
  });
});
