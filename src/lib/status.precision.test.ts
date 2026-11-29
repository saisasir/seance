import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { baseSignals, signalsArbitrary } from "../../test/statusSignals";
import { classifyStatus, type StatusSignals } from "./status";

// readme-signal-precision tests, updated for signal-depth. A moved README is now one weak decay signal: it needs a
// second one (here long silence, which `baseSignals` has) to make a quiet repository dead. Each change says what it was.
const base: StatusSignals = baseSignals;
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

  it("stays alive with a big backlog, because recent activity always wins over decay signals", () => {
    // Was: "because decay needs two quiet years". Now decay signals only count for quiet repositories.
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

  it("says a release or merged pull request, not a commit, kept it alive when that is the source", () => {
    const r = classify({ readmeSignal: "moved", daysSinceLastRealCommit: 2000, daysSinceLastRelease: 15 });
    expect(r.status).toBe("alive");
    expect(r.reasons).toContain("The README mentions a move, but there was a release within the last year, so the project is still active.");
  });
});

describe("a moved README without recent activity", () => {
  // Was: "is still dead after a commit N days ago" on its own. Now dead needs a second decay signal. With a backlog
  // and long silence (base: unknown trend, nobody in the last year) the move is the second one from 730 days on.
  it.each([800, 5000, null])("is dead after a commit %s days ago with long silence and a backlog", (days) => {
    const r = classify({ readmeSignal: "moved", daysSinceLastRealCommit: days, openIssueCount: 1 });
    expect(r.status).toBe("dead");
    expect(r.reasons.join(" ")).toContain("moved");
    expect(r.reasons).not.toContain(MOVE_REASON);
  });

  it.each([366, 729])("is complete with one warning after a commit %s days ago, before long silence starts", (days) => {
    const r = classify({ readmeSignal: "moved", daysSinceLastRealCommit: days, openIssueCount: 1 });
    expect(r.status).toBe("complete");
    expect(r.reasons[0]).toContain("only one warning sign");
  });

  it("names the move without README text, as before", () => {
    const named = classify({ readmeSignal: "moved", movedTo: "acme/next", daysSinceLastRealCommit: 800, openIssueCount: 1 });
    expect(named.reasons).toContain("The README says the project moved to another GitHub repository.");
    expect(classify({ readmeSignal: "moved", daysSinceLastRealCommit: 800, openIssueCount: 1 }).reasons).toContain(
      "The README says the project moved, but it names no GitHub repository as the new home.",
    );
  });
});

// Was "archived still always gives dead; deprecated does when quiet". Since signal-depth only archived always gives
// dead. A quiet deprecated README needs a second decay signal, like any README phrase.
describe("archived still always gives dead", () => {
  it.each([0, 5, 365])("archived with a moved README and a commit %s days ago is dead for being archived", (days) => {
    const r = classify({ archived: true, readmeSignal: "moved", daysSinceLastRealCommit: days });
    expect(r.status).toBe("dead");
    expect(r.reasons[0]).toContain("archived");
    expect(r.reasons).not.toContain(MOVE_REASON);
  });

  it.each([800, null])("a deprecated README with a commit %s days ago and long silence is dead", (days) => {
    const r = classify({ readmeSignal: "deprecated", daysSinceLastRealCommit: days, openIssueCount: 1 });
    expect(r.status).toBe("dead");
    expect(r.reasons).toContain("The README says the project is deprecated or no longer maintained.");
  });
});

describe("properties", () => {
  it("P2: a repository with activity within 365 days is dead only if it is archived", () => {
    fc.assert(
      fc.property(signalsArbitrary, fc.integer({ min: 0, max: 365 }), (s, days) => {
        const input = { ...s, daysSinceLastRealCommit: days };
        const status = classifyStatus(input).status;
        expect(status === "dead").toBe(input.archived);
        if (!input.archived) expect(status).toBe("alive");
      }),
    );
  });

  it("P3: an archived repository is never complete or alive", () => {
    // Was: also "a deprecated one with no human commit in 365 days". signal-depth replaced that rule.
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        expect(classifyStatus({ ...s, archived: true }).status).toBe("dead");
      }),
    );
  });

  it("a moved README alone never makes a quiet repository dead", () => {
    // Was: "a moved README is still dead when the last commit is more than 365 days ago". Now it is one weak signal.
    fc.assert(
      fc.property(fc.option(fc.integer({ min: 366, max: 10_000 }), { nil: null }), (days) => {
        const input = { ...base, commitTrend: "steady" as const, readmeSignal: "moved" as const, daysSinceLastRealCommit: days, openIssueCount: 3 };
        expect(classifyStatus(input).status).toBe("complete");
      }),
    );
  });
});
