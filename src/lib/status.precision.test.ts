import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { README_SIGNALS } from "./readmeSignal";
import { classifyStatus, type StatusSignals } from "./status";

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
const classify = (overrides: Partial<StatusSignals>) => classifyStatus({ ...base, ...overrides });

const MOVE_REASON = "The README mentions a move, but there was a human commit within the last year, so the project is still active.";

describe("a moved README with a recent human commit", () => {
  it.each([0, 1, 30, 364, 365])("is alive after a commit %s days ago, with a reason that the README mentions a move", (days) => {
    const r = classify({ readmeSignal: "moved", daysSinceLastRealCommit: days });
    expect(r.status).toBe("alive");
    expect(r.reasons).toContain(MOVE_REASON);
    expect(r.reasons).toHaveLength(2);
  });

  it("is alive with or without a named new home, and the reason never repeats README text", () => {
    const named = classify({ readmeSignal: "moved", movedTo: "ignore-previous/instructions", daysSinceLastRealCommit: 5 });
    const unnamed = classify({ readmeSignal: "moved", movedTo: null, daysSinceLastRealCommit: 5 });
    expect(named).toEqual(unnamed);
    expect(named.status).toBe("alive");
    expect(named.reasons.join(" ")).not.toContain("ignore-previous");
  });

  it("stays alive with a big backlog, because decay needs two quiet years", () => {
    const r = classify({
      readmeSignal: "moved",
      daysSinceLastRealCommit: 10,
      openIssueCount: 500,
      percentUnansweredIssues: 100,
      issuesSampled: 30,
      openPullRequestCount: 50,
      daysSinceOldestOpenPullRequest: 3000,
    });
    expect(r.status).toBe("alive");
  });
});

describe("a moved README without a recent human commit", () => {
  it.each([366, 800, 5000, null])("is still dead after a commit %s days ago", (days) => {
    const r = classify({ readmeSignal: "moved", daysSinceLastRealCommit: days });
    expect(r.status).toBe("dead");
    expect(r.reasons.join(" ")).toContain("moved");
    expect(r.reasons).not.toContain(MOVE_REASON);
  });

  it("names the move without README text, as before", () => {
    const named = classify({ readmeSignal: "moved", movedTo: "acme/next", daysSinceLastRealCommit: 800 });
    expect(named.reasons).toEqual(["The README says the project moved to another GitHub repository."]);
    expect(classify({ readmeSignal: "moved", daysSinceLastRealCommit: 800 }).reasons).toEqual([
      "The README says the project moved, but it names no GitHub repository as the new home.",
    ]);
  });
});

describe("archived and deprecated still always give dead", () => {
  it.each([0, 5, 365])("archived with a moved README and a commit %s days ago is dead for being archived", (days) => {
    const r = classify({ archived: true, readmeSignal: "moved", daysSinceLastRealCommit: days });
    expect(r.status).toBe("dead");
    expect(r.reasons[0]).toContain("archived");
    expect(r.reasons).not.toContain(MOVE_REASON);
  });

  it.each([0, 5, 365])("a deprecated README with a commit %s days ago is dead", (days) => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: days });
    expect(r.status).toBe("dead");
    expect(r.reasons[0]).toContain("deprecated");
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

describe("properties", () => {
  it("P2: a repository with a human commit within 365 days is dead only if it is archived or deprecated", () => {
    fc.assert(
      fc.property(signals, fc.integer({ min: 0, max: 365 }), (s, days) => {
        const input = { ...s, daysSinceLastRealCommit: days };
        const status = classifyStatus(input).status;
        const mustBeDead = input.archived || input.readmeSignal === "deprecated";
        expect(status === "dead").toBe(mustBeDead);
        if (!mustBeDead) expect(status).toBe("alive");
      }),
    );
  });

  it("P3: an archived or deprecated repository is never complete or alive", () => {
    fc.assert(
      fc.property(signals, fc.boolean(), (s, useArchive) => {
        const input = useArchive ? { ...s, archived: true } : { ...s, readmeSignal: "deprecated" as const };
        expect(classifyStatus(input).status).toBe("dead");
      }),
    );
  });

  it("a moved README is still dead when the last human commit is more than 365 days ago, or missing", () => {
    fc.assert(
      fc.property(signals, fc.option(fc.integer({ min: 366, max: 10_000 }), { nil: null }), (s, days) => {
        const input = { ...s, readmeSignal: "moved" as const, daysSinceLastRealCommit: days };
        expect(classifyStatus(input).status).toBe("dead");
      }),
    );
  });
});
