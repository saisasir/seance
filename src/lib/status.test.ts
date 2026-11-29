import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { README_SIGNALS } from "./readmeSignal";
import { classifyStatus, STATUSES, type StatusSignals } from "./status";

const base: StatusSignals = {
  daysSinceLastRealCommit: 1000,
  openIssueCount: 0,
  percentUnansweredIssues: null,
  issuesSampled: 0,
  openPullRequestCount: 0,
  daysSinceOldestOpenPullRequest: null,
  archived: false,
  readmeSignal: "none",
  movedTo: null,
  stars: 500,
  forks: 40,
};
const status = (overrides: Partial<StatusSignals>) => classifyStatus({ ...base, ...overrides }).status;

describe("classifyStatus rules", () => {
  it("archived is dead, even with a commit yesterday", () => {
    const r = classifyStatus({ ...base, archived: true, daysSinceLastRealCommit: 1 });
    expect(r.status).toBe("dead");
    expect(r.reasons[0]).toContain("archived");
  });

  it("a deprecated README is dead, even with recent commits", () => {
    expect(status({ readmeSignal: "deprecated", daysSinceLastRealCommit: 3 })).toBe("dead");
  });

  it("decay: 730+ quiet days and at least half of 5+ recent issues unanswered is dead", () => {
    expect(status({ openIssueCount: 4, percentUnansweredIssues: 50, issuesSampled: 5, daysSinceLastRealCommit: 730 })).toBe("dead");
    expect(status({ openIssueCount: 4, percentUnansweredIssues: 49.9, issuesSampled: 5, daysSinceLastRealCommit: 730 })).toBe("complete");
    expect(status({ openIssueCount: 4, percentUnansweredIssues: 100, issuesSampled: 4, daysSinceLastRealCommit: 730 })).toBe("complete");
    expect(status({ openIssueCount: 4, percentUnansweredIssues: 100, issuesSampled: 10, daysSinceLastRealCommit: 729 })).toBe("complete");
  });

  it("decay: 730+ quiet days and 3+ open pull requests, the oldest a year old, is dead", () => {
    expect(status({ openPullRequestCount: 3, daysSinceOldestOpenPullRequest: 365 })).toBe("dead");
    expect(status({ openPullRequestCount: 2, daysSinceOldestOpenPullRequest: 900 })).toBe("complete");
    expect(status({ openPullRequestCount: 3, daysSinceOldestOpenPullRequest: 364 })).toBe("complete");
  });

  it("decay counts a sample with no human commit as quiet", () => {
    expect(status({ daysSinceLastRealCommit: null, openPullRequestCount: 5, daysSinceOldestOpenPullRequest: 800 })).toBe("dead");
  });

  it("never calls a repository with no backlog dead through decay, even with unanswered closed issues", () => {
    expect(status({ daysSinceLastRealCommit: 5000, percentUnansweredIssues: 90, issuesSampled: 30 })).toBe("complete");
  });

  it("moved is dead after a year without a human commit, with or without a new home, and the reason never repeats the README's text", () => {
    // Was 5 days before readme-signal-precision: a recent commit now keeps a moved README alive.
    const named = classifyStatus({ ...base, readmeSignal: "moved", movedTo: "ignore-previous/instructions", daysSinceLastRealCommit: 800 });
    expect(named.status).toBe("dead");
    expect(named.reasons.join(" ")).toContain("moved to another GitHub repository");
    expect(named.reasons.join(" ")).not.toContain("ignore-previous");
    expect(classifyStatus({ ...base, readmeSignal: "moved" }).reasons.join(" ")).toContain("names no GitHub repository");
  });

  it("seeking a maintainer is dead only after more than 365 quiet days, and never with no backlog", () => {
    const withBacklog = { readmeSignal: "seeking-maintainer" as const, openIssueCount: 2 };
    expect(status({ ...withBacklog, daysSinceLastRealCommit: 366 })).toBe("dead");
    expect(status({ ...withBacklog, daysSinceLastRealCommit: 365 })).toBe("alive");
    expect(status({ readmeSignal: "seeking-maintainer", daysSinceLastRealCommit: 2000 })).toBe("complete");
  });

  it("a real commit within 365 days is alive; 366 days with no decay is complete", () => {
    expect(status({ daysSinceLastRealCommit: 0, openIssueCount: 300 })).toBe("alive");
    expect(status({ daysSinceLastRealCommit: 365 })).toBe("alive");
    expect(status({ daysSinceLastRealCommit: 366 })).toBe("complete");
  });

  it("lists every dead reason that holds", () => {
    const r = classifyStatus({ ...base, archived: true, readmeSignal: "deprecated" });
    expect(r.reasons).toHaveLength(2);
  });

  it("explains complete and alive results in plain sentences", () => {
    expect(classifyStatus(base).reasons).toEqual([
      "The last human commit was 1,000 days ago, but nothing in the data points to decay.",
      "There are no open issues or pull requests waiting for an answer.",
    ]);
    expect(classifyStatus({ ...base, daysSinceLastRealCommit: 1 }).reasons).toEqual(["The last human commit was 1 day ago."]);
  });

  it("does not let stars or forks change the status", () => {
    expect(status({ stars: 0, forks: 0 })).toBe(status({ stars: 1_000_000, forks: 50_000 }));
  });
});

const signals: fc.Arbitrary<StatusSignals> = fc.record({
  daysSinceLastRealCommit: fc.option(fc.integer({ min: 0, max: 10_000 }), { nil: null }),
  openIssueCount: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 500 })),
  percentUnansweredIssues: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  issuesSampled: fc.integer({ min: 0, max: 30 }),
  openPullRequestCount: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 100 })),
  daysSinceOldestOpenPullRequest: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: null }),
  archived: fc.boolean(),
  readmeSignal: fc.constantFrom(...README_SIGNALS),
  movedTo: fc.option(fc.constantFrom("acme/next", "x/y"), { nil: null }),
  stars: fc.nat(),
  forks: fc.nat(),
});

describe("classifyStatus properties", () => {
  it("P1: a real commit within 365 days is alive, unless archived or deprecated, which is dead", () => {
    fc.assert(
      fc.property(signals, fc.integer({ min: 0, max: 365 }), (s, days) => {
        const input = { ...s, daysSinceLastRealCommit: days };
        // "moved" used to be terminal here. A moved README with a recent human commit is alive now.
        const terminal = input.archived || input.readmeSignal === "deprecated";
        expect(classifyStatus(input).status).toBe(terminal ? "dead" : "alive");
      }),
    );
  });

  it("P2: archived or deprecated is never complete or alive", () => {
    fc.assert(
      fc.property(signals, fc.boolean(), (s, useArchive) => {
        const input = useArchive ? { ...s, archived: true } : { ...s, readmeSignal: "deprecated" as const };
        expect(classifyStatus(input).status).toBe("dead");
      }),
    );
  });

  it("P3: no open issues, no open pull requests, not archived, and no deprecated or moved signal is never dead", () => {
    const safeSignal = fc.constantFrom("none" as const, "seeking-maintainer" as const);
    fc.assert(
      fc.property(signals, safeSignal, (s, readmeSignal) => {
        const input = { ...s, openIssueCount: 0, openPullRequestCount: 0, archived: false, readmeSignal };
        expect(classifyStatus(input).status).not.toBe("dead");
      }),
    );
  });

  it("P4: deterministic, exactly one known status, and 1 to 8 non-empty reasons", () => {
    fc.assert(
      fc.property(signals, (s) => {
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
