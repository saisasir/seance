import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { baseSignals, signalsArbitrary } from "../../test/statusSignals";
import { classifyStatus, STATUSES, type StatusSignals } from "./status";

// signal-depth rewrote the rules: activity (commit, release, merged pull request) first, then two decay signals
// for dead. `base` is quiet for 1,000 days with an unknown trend and no contributors, which is the long-silence
// decay signal. Tests that need a clean quiet repository set commitTrend "steady". Each changed test says what it was.
const base: StatusSignals = baseSignals;
const clean: Partial<StatusSignals> = { commitTrend: "steady" };
const status = (overrides: Partial<StatusSignals>) => classifyStatus({ ...base, ...overrides }).status;

describe("classifyStatus rules", () => {
  it("archived is dead, even with a commit yesterday", () => {
    const r = classifyStatus({ ...base, archived: true, daysSinceLastRealCommit: 1 });
    expect(r.status).toBe("dead");
    expect(r.reasons[0]).toContain("archived");
  });

  it("a deprecated README is alive with a recent commit, complete alone when quiet, and dead with a second decay signal", () => {
    // Was: dead after a year without a human commit. Since signal-depth a README phrase is one weak signal.
    expect(status({ ...clean, readmeSignal: "deprecated", daysSinceLastRealCommit: 3 })).toBe("alive");
    expect(status({ ...clean, readmeSignal: "deprecated", daysSinceLastRealCommit: 366, openIssueCount: 1 })).toBe("complete");
    expect(status({ readmeSignal: "deprecated", daysSinceLastRealCommit: 1000, openIssueCount: 1 })).toBe("dead");
  });

  it("decay: at least half of 5+ recent issues unanswered is one decay signal, dead with long silence", () => {
    // Was: 730+ quiet days and the unanswered share was enough on its own. Now long silence is the second signal.
    const issues = { openIssueCount: 4, issuesSampled: 5 };
    expect(status({ ...issues, percentUnansweredIssues: 50, daysSinceLastRealCommit: 730 })).toBe("dead");
    expect(status({ ...issues, percentUnansweredIssues: 49.9, daysSinceLastRealCommit: 730 })).toBe("complete");
    expect(status({ ...issues, percentUnansweredIssues: 100, issuesSampled: 4, daysSinceLastRealCommit: 730 })).toBe("complete");
    expect(status({ ...issues, percentUnansweredIssues: 100, issuesSampled: 10, daysSinceLastRealCommit: 729 })).toBe("complete");
    expect(status({ ...issues, ...clean, percentUnansweredIssues: 100, issuesSampled: 10, daysSinceLastRealCommit: 2000 })).toBe("complete");
  });

  it("decay: 3+ open pull requests, the oldest a year old, is one decay signal", () => {
    // Was: dead on its own after 730 quiet days. With long silence (base) it is still dead.
    expect(status({ openPullRequestCount: 3, daysSinceOldestOpenPullRequest: 365 })).toBe("dead");
    expect(status({ openPullRequestCount: 2, daysSinceOldestOpenPullRequest: 900 })).toBe("complete");
    expect(status({ openPullRequestCount: 3, daysSinceOldestOpenPullRequest: 364 })).toBe("complete");
    expect(status({ ...clean, openPullRequestCount: 3, daysSinceOldestOpenPullRequest: 900 })).toBe("complete");
  });

  it("decay counts a sample with no activity at all as quiet and silent", () => {
    expect(status({ daysSinceLastRealCommit: null, openPullRequestCount: 5, daysSinceOldestOpenPullRequest: 800 })).toBe("dead");
  });

  it("never calls a repository with no backlog dead, even with unanswered closed issues and other warnings", () => {
    expect(status({ daysSinceLastRealCommit: 5000, percentUnansweredIssues: 90, issuesSampled: 30 })).toBe("complete");
    expect(status({ daysSinceLastRealCommit: 5000, readmeSignal: "deprecated", ciStatus: "failing" })).toBe("complete");
  });

  it("a moved README counts as one decay signal when quiet, and the reason never repeats the README's text", () => {
    // Was: dead after a year without a human commit. Now it needs a second signal: here, long silence.
    const named = classifyStatus({ ...base, readmeSignal: "moved", movedTo: "ignore-previous/instructions", daysSinceLastRealCommit: 800, openIssueCount: 1 });
    expect(named.status).toBe("dead");
    expect(named.reasons.join(" ")).toContain("moved to another GitHub repository");
    expect(named.reasons.join(" ")).not.toContain("ignore-previous");
    expect(classifyStatus({ ...base, readmeSignal: "moved", openIssueCount: 1 }).reasons.join(" ")).toContain("names no GitHub repository");
    expect(status({ ...clean, readmeSignal: "moved", daysSinceLastRealCommit: 800, openIssueCount: 1 })).toBe("complete");
  });

  it("seeking a maintainer counts only when quiet, and never with no backlog", () => {
    // Was: dead after more than 365 quiet days with a backlog. Now it needs a second decay signal.
    const withBacklog = { ...clean, readmeSignal: "seeking-maintainer" as const, openIssueCount: 2 };
    expect(status({ ...withBacklog, daysSinceLastRealCommit: 366 })).toBe("complete");
    expect(status({ ...withBacklog, daysSinceLastRealCommit: 366, ciStatus: "failing" })).toBe("dead");
    expect(status({ ...withBacklog, daysSinceLastRealCommit: 365 })).toBe("alive");
    expect(status({ readmeSignal: "seeking-maintainer", daysSinceLastRealCommit: 2000 })).toBe("complete");
  });

  it("a real commit within 365 days is alive; 366 days with no decay is complete", () => {
    expect(status({ daysSinceLastRealCommit: 0, openIssueCount: 300 })).toBe("alive");
    expect(status({ daysSinceLastRealCommit: 365 })).toBe("alive");
    expect(status({ ...clean, daysSinceLastRealCommit: 366 })).toBe("complete");
  });

  it("lists every dead reason that holds", () => {
    // Archived and quiet: the archived reason, the README, and long silence.
    const r = classifyStatus({ ...base, archived: true, readmeSignal: "deprecated" });
    expect(r.reasons).toHaveLength(3);
  });

  it("explains complete and alive results in plain sentences", () => {
    // Was: base gave the two "nothing points to decay" lines. base is now silent, so a clean quiet repository
    // sets a steady trend, and base itself names its one warning sign.
    expect(classifyStatus({ ...base, ...clean }).reasons).toEqual([
      "The last human commit was 1,000 days ago, but nothing in the data points to decay.",
      "There are no open issues or pull requests waiting for an answer.",
    ]);
    expect(classifyStatus(base).reasons).toEqual([
      "The last human commit was 1,000 days ago, and only one warning sign showed up, which is not enough to call it dead.",
      "No activity of any kind for 1,000 days, the commit trend is unknown, and nobody committed in the last year.",
      "There are no open issues or pull requests waiting for an answer.",
    ]);
    expect(classifyStatus({ ...base, daysSinceLastRealCommit: 1 }).reasons).toEqual(["The last human commit was 1 day ago."]);
  });

  it("does not let stars or forks change the status", () => {
    expect(status({ stars: 0, forks: 0 })).toBe(status({ stars: 1_000_000, forks: 50_000 }));
  });
});

describe("classifyStatus properties", () => {
  it("P1: activity within 365 days is alive, unless archived, which is dead", () => {
    // Was: only the human commit counted. Now the freshest of commit, release, and merged pull request counts.
    fc.assert(
      fc.property(signalsArbitrary, fc.integer({ min: 0, max: 365 }), (s, days) => {
        const input = { ...s, daysSinceLastRealCommit: days };
        expect(classifyStatus(input).status).toBe(input.archived ? "dead" : "alive");
      }),
    );
  });

  it("P2: archived is never complete or alive", () => {
    // Was: also "deprecated without a human commit in 365 days". signal-depth replaced that rule.
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        expect(classifyStatus({ ...s, archived: true }).status).toBe("dead");
      }),
    );
  });

  it("P3: no open issues, no open pull requests, and not archived is never dead", () => {
    // Was: also required no deprecated or moved README. signal-depth Requirement 2.3 dropped that exception.
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        const input = { ...s, openIssueCount: 0, openPullRequestCount: 0, archived: false };
        expect(classifyStatus(input).status).not.toBe("dead");
      }),
    );
  });

  it("P4: deterministic, exactly one known status, and 1 to 8 non-empty reasons", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        const a = classifyStatus(s);
        expect(classifyStatus({ ...s })).toEqual(a);
        expect(STATUSES).toContain(a.status);
        expect(a.reasons.length).toBeGreaterThanOrEqual(1);
        expect(a.reasons.length).toBeLessThanOrEqual(8);
        for (const reason of a.reasons) expect(reason.trim().length).toBeGreaterThan(0);
      }),
    );
  });
});
