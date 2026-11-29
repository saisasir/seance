import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { baseSignals, quietSignalsArbitrary, signalsArbitrary } from "../../test/statusSignals";
import { README_SIGNALS } from "./readmeSignal";
import { classifyStatus, EVIDENCE_STRENGTHS, freshestActivity, type StatusSignals } from "./status";

const classify = (overrides: Partial<StatusSignals>) => classifyStatus({ ...baseSignals, ...overrides });

/** A repository that is quiet but otherwise clean: some recent contributors' history, a steady trend, no warnings. */
const quietClean: Partial<StatusSignals> = { daysSinceLastRealCommit: 900, commitTrend: "steady", distinctContributors12m: 0 };
const pilingUp: Partial<StatusSignals> = { openIssueCount: 40, percentUnansweredIssues: 80, issuesSampled: 30 };

describe("activity from releases and merged pull requests", () => {
  it("is alive with old commits but a release last month, and says the release is the source", () => {
    const r = classify({ daysSinceLastRealCommit: 1500, daysSinceLastRelease: 30 });
    expect(r.status).toBe("alive");
    expect(r.activitySource).toBe("release");
    expect(r.daysSinceLastActivity).toBe(30);
    expect(r.reasons).toEqual(["The last release was published 30 days ago.", "The last human commit was 1,500 days ago."]);
  });

  it("is alive with old commits but a merged pull request last month", () => {
    const r = classify({ daysSinceLastRealCommit: 1500, daysSinceLastMergedPullRequest: 25 });
    expect(r.status).toBe("alive");
    expect(r.activitySource).toBe("merged-pr");
    expect(r.reasons[0]).toBe("The last pull request was merged 25 days ago.");
  });

  it("takes the freshest of the three, preferring commits on a tie", () => {
    expect(freshestActivity({ daysSinceLastRealCommit: 10, daysSinceLastRelease: 10, daysSinceLastMergedPullRequest: 10 })).toEqual({
      days: 10,
      source: "commit",
    });
    expect(freshestActivity({ daysSinceLastRealCommit: null, daysSinceLastRelease: null, daysSinceLastMergedPullRequest: 3 })).toEqual({
      days: 3,
      source: "merged-pr",
    });
    expect(freshestActivity({ daysSinceLastRealCommit: null, daysSinceLastRelease: null, daysSinceLastMergedPullRequest: null })).toEqual({
      days: null,
      source: "none",
    });
  });
});

describe("quiet repositories need two decay signals to be dead", () => {
  it("is dead with old everything, piled-up issues, and failing CI", () => {
    const r = classify({ ...quietClean, ...pilingUp, ciStatus: "failing", daysSinceLatestCiRun: 800 });
    expect(r.status).toBe("dead");
    expect(r.reasons).toEqual([
      "The last human commit was 900 days ago.",
      "80% of the 30 most recent issues have no reply.",
      "The last two finished CI runs on the default branch both failed.",
    ]);
  });

  it("is complete with old everything and one warning sign only, and names the sign", () => {
    const r = classify({ ...quietClean, ...pilingUp });
    expect(r.status).toBe("complete");
    expect(r.reasons[0]).toBe("The last human commit was 900 days ago, and only one warning sign showed up, which is not enough to call it dead.");
    expect(r.reasons).toContain("80% of the 30 most recent issues have no reply.");
  });

  it("is complete with a warning when a quiet repository has only a deprecated README", () => {
    const r = classify({ ...quietClean, daysSinceLastRealCommit: 400, readmeSignal: "deprecated", openIssueCount: 3 });
    expect(r.status).toBe("complete");
    expect(r.reasons).toContain("The README says the project is deprecated or no longer maintained.");
    expect(r.reasons[0]).toContain("only one warning sign");
  });

  it("counts long silence as a decay signal: 730+ days, declining or unknown trend, at most one contributor", () => {
    const silent = { daysSinceLastRealCommit: 2000, commitTrend: "unknown" as const, distinctContributors12m: 0 };
    expect(classify({ ...silent, ...pilingUp }).status).toBe("dead");
    expect(classify({ ...silent, ...pilingUp, commitTrend: "steady" }).status).toBe("complete");
    expect(classify({ ...silent, ...pilingUp, daysSinceLastRealCommit: 729 }).status).toBe("complete");
    expect(classify({ ...silent, ...pilingUp, daysSinceLastRelease: 700 }).status).toBe("complete");
  });

  it("counts README signals as one, however many phrases there are", () => {
    for (const readmeSignal of ["deprecated", "moved", "seeking-maintainer"] as const) {
      expect(classify({ ...quietClean, openIssueCount: 2, readmeSignal }).status).toBe("complete");
      expect(classify({ ...quietClean, openIssueCount: 2, readmeSignal, ciStatus: "failing" }).status).toBe("dead");
    }
  });

  it("is never dead with no backlog, even with several warning signs", () => {
    const r = classify({ daysSinceLastRealCommit: 3000, readmeSignal: "deprecated", ciStatus: "failing" });
    expect(r.status).toBe("complete");
    expect(r.reasons[0]).toContain("3 warning signs showed up, but nothing is waiting for an answer, so it is not dead.");
  });
});

describe("archived", () => {
  it("is dead with a commit yesterday, and lists only the archived reason", () => {
    const r = classify({ archived: true, daysSinceLastRealCommit: 1, readmeSignal: "deprecated" });
    expect(r.status).toBe("dead");
    expect(r.reasons).toEqual(["GitHub marks the repository as archived, so it is read-only."]);
  });

  it("lists the decay signals as well when the repository is also quiet", () => {
    const r = classify({ archived: true, ...quietClean, readmeSignal: "deprecated" });
    expect(r.reasons).toEqual([
      "GitHub marks the repository as archived, so it is read-only.",
      "The README says the project is deprecated or no longer maintained.",
    ]);
  });
});

describe("status evidence", () => {
  it("lists every signal in a fixed order, with which way it points, and no README text", () => {
    const r = classify({ daysSinceLastRealCommit: 5, daysSinceLastRelease: 40, ciStatus: "passing", daysSinceLatestCiRun: 2, distinctContributors12m: 4, commitTrend: "growing", readmeSignal: "moved", movedTo: "ignore-previous/instructions" });
    expect(r.evidence.map((e) => e.signal)).toEqual([
      "archived",
      "lastCommit",
      "lastRelease",
      "lastMergedPullRequest",
      "ci",
      "contributors",
      "commitTrend",
      "unansweredIssues",
      "openPullRequests",
      "readme",
      "license",
      "issueCloseRate",
    ]);
    expect(Object.fromEntries(r.evidence.map((e) => [e.signal, `${e.value} (${e.direction})`]))).toMatchObject({
      lastCommit: "5 days ago (alive)",
      lastRelease: "40 days ago (alive)",
      ci: "passing, last run 2 days ago (alive)",
      contributors: "4 in the last year (alive)",
      readme: "mentions a move (decay)",
    });
    expect(JSON.stringify(r)).not.toContain("ignore-previous");
  });

  it("marks an old passing CI run neutral, and says when a signal was unavailable", () => {
    const r = classify({ ciStatus: "passing", daysSinceLatestCiRun: 900, unavailableSignals: ["release"] });
    const bySignal = Object.fromEntries(r.evidence.map((e) => [e.signal, e]));
    expect(bySignal.ci).toEqual({ signal: "ci", value: "passing, last run 900 days ago", direction: "neutral" });
    expect(bySignal.lastRelease?.value).toBe("unavailable");
  });

  it("adds a silence item only when long silence holds", () => {
    expect(classify({ daysSinceLastRealCommit: 2000 }).evidence.some((e) => e.signal === "silence")).toBe(true);
    expect(classify({ daysSinceLastRealCommit: 2000, distinctContributors12m: 2 }).evidence.some((e) => e.signal === "silence")).toBe(false);
  });
});

describe("evidence strength", () => {
  it("is high when 3+ signals agree and nothing weakens them", () => {
    const r = classify({ daysSinceLastRealCommit: 2, daysSinceLastRelease: 20, distinctContributors12m: 5, commitTrend: "steady" });
    expect(r.evidenceStrength).toBe("high");
    expect(r.evidenceNote).toBe("4 signals support this status.");
  });

  it("is medium when 2 agree", () => {
    const r = classify({ daysSinceLastRealCommit: 2, distinctContributors12m: 3 });
    expect(r.evidenceStrength).toBe("medium");
  });

  // Was "low" here. The live benchmark showed that rule rated vercel/next.js, facebook/react, and
  // anthropics/claude-code "low" with 5 signals for and 1 or 2 against, because the 30-issue and 100-PR samples are
  // almost always full. Now a limit with disagreement caps the rating at medium (still never high, so P9 holds).
  it("is at most medium when a sample limit was hit and signals disagree, and says why", () => {
    const r = classify({
      daysSinceLastRealCommit: 2,
      daysSinceLastRelease: 20,
      distinctContributors12m: 5,
      commitTrend: "steady",
      ...pilingUp,
      sampleLimitHit: true,
    });
    expect(r.status).toBe("alive");
    expect(r.evidenceStrength).toBe("medium");
    expect(r.evidenceNote).toBe(
      "4 signals support this status, 1 points the other way, and the samples hit their size limits, so the picture may be incomplete.",
    );
  });

  it("is low when as many signals point against the status as for it", () => {
    const r = classify({ daysSinceLastRealCommit: 2, distinctContributors12m: 5, ...pilingUp, readmeSignal: "deprecated" });
    expect(r.status).toBe("alive");
    expect(r.evidenceStrength).toBe("low");
  });

  it("is lowered by an unavailable signal only when signals disagree", () => {
    const strong = { daysSinceLastRealCommit: 2, daysSinceLastRelease: 20, distinctContributors12m: 5, commitTrend: "steady" as const };
    expect(classify({ ...strong, unavailableSignals: ["ci"] }).evidenceStrength).toBe("high");
    const r = classify({ ...strong, unavailableSignals: ["ci"], readmeSignal: "deprecated" });
    // Was "low". Now capped at medium, like a sample limit.
    expect(r.evidenceStrength).toBe("medium");
    expect(r.evidenceNote).toContain("GitHub did not answer for CI");
  });

  it("rates complete by quiet, no backlog, no backlog decay, CI not failing, and a license", () => {
    const r = classify({ ...quietClean });
    expect(r.status).toBe("complete");
    expect(r.evidenceStrength).toBe("high");
    expect(r.evidenceNote).toBe("5 signals support this status.");
  });
});

// ---- properties ----

describe("properties", () => {
  it("P1: archived is never alive or complete", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        expect(classifyStatus({ ...s, archived: true }).status).toBe("dead");
      }),
    );
  });

  it("P2: with the freshest activity within 365 days and not archived, the status is alive", () => {
    fc.assert(
      fc.property(signalsArbitrary, fc.integer({ min: 0, max: 365 }), fc.constantFrom("commit", "release", "merged") as fc.Arbitrary<string>, (s, days, which) => {
        const input = {
          ...s,
          archived: false,
          ...(which === "commit" && { daysSinceLastRealCommit: days }),
          ...(which === "release" && { daysSinceLastRelease: days }),
          ...(which === "merged" && { daysSinceLastMergedPullRequest: days }),
        };
        expect(classifyStatus(input).status).toBe("alive");
      }),
    );
  });

  it("P3: a repository is dead only if archived, or quiet with at least two decay signals", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        const r = classifyStatus(s);
        if (r.status !== "dead" || s.archived) return;
        const quiet = r.daysSinceLastActivity === null || r.daysSinceLastActivity > 365;
        const kinds = new Set(
          r.evidence.filter((e) => e.direction === "decay").map((e) => (e.signal === "unansweredIssues" || e.signal === "openPullRequests" ? "backlog" : e.signal)),
        );
        expect(quiet).toBe(true);
        expect(kinds.size).toBeGreaterThanOrEqual(2);
      }),
    );
  });

  it("P4: a README phrase alone never makes a repository dead when every other signal is clean", () => {
    fc.assert(
      fc.property(quietSignalsArbitrary, fc.constantFrom(...README_SIGNALS), (s, readmeSignal) => {
        const clean = {
          ...s,
          archived: false,
          readmeSignal,
          percentUnansweredIssues: s.percentUnansweredIssues === null ? null : Math.min(s.percentUnansweredIssues, 49),
          openPullRequestCount: Math.min(s.openPullRequestCount, 2),
          ciStatus: s.ciStatus === "failing" ? ("unknown" as const) : s.ciStatus,
          // Not long silence: someone committed recently enough to count, or the trend is steady.
          commitTrend: "steady" as const,
        };
        expect(classifyStatus(clean).status).not.toBe("dead");
      }),
    );
  });

  it("P9: evidence strength is always one of three, and never high when a sample limit was hit and signals disagree", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        const r = classifyStatus(s);
        expect(EVIDENCE_STRENGTHS).toContain(r.evidenceStrength);
        expect(r.evidenceNote.length).toBeGreaterThan(0);
        expect(r.evidenceNote.length).toBeLessThanOrEqual(300);
        const against = r.status === "dead" ? "alive" : "decay";
        const disagree = r.evidence.some((e) => e.direction === against);
        if (s.sampleLimitHit && disagree) expect(r.evidenceStrength).not.toBe("high");
      }),
    );
  });

  it("is deterministic, with 1 to 8 non-empty reasons and evidence values that fit the schema", () => {
    fc.assert(
      fc.property(signalsArbitrary, (s) => {
        const a = classifyStatus(s);
        expect(classifyStatus({ ...s })).toEqual(a);
        expect(a.reasons.length).toBeGreaterThanOrEqual(1);
        expect(a.reasons.length).toBeLessThanOrEqual(8);
        for (const e of a.evidence) expect(e.value.length).toBeLessThanOrEqual(120);
      }),
    );
  });
});
