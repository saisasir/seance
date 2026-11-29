import { describe, expect, it } from "vitest";
import { backlogPoints, COMPLETE_LABEL, forkPoints, issuePoints, labelFor, recencyPoints, revivalLabel, revivalScore, SCORE_MAX } from "./score";

describe("recencyPoints (max 25)", () => {
  it.each([
    [0, 25],
    [180, 25],
    [181, 19],
    [365, 19],
    [366, 13],
    [730, 13],
    [731, 6],
    [1460, 6],
    [1461, 0],
    [10_000, 0],
    [null, 0],
  ])("%s days -> %s", (days, pts) => {
    expect(recencyPoints(days)).toBe(pts);
  });
});

describe("issuePoints", () => {
  it.each([
    [null, 10],
    [0, 20],
    [100, 0],
    [50, 10],
    [25, 15],
    [100 / 3, 13],
  ])("%s%% unanswered -> %s", (pct, pts) => {
    expect(issuePoints(pct)).toBe(pts);
  });
});

describe("forkPoints", () => {
  it.each([
    [0, 0],
    [1, 5],
    [3, 15],
    [5, 15],
  ])("%s forks -> %s", (n, pts) => {
    expect(forkPoints(n)).toBe(pts);
  });
});

describe("backlogPoints (max 15)", () => {
  it.each([
    [0, 15],
    [1, 10],
    [3, 10],
    [4, 5],
    [10, 5],
    [11, 0],
    [5000, 0],
  ])("%s open issues and pull requests -> %s", (n, pts) => {
    expect(backlogPoints(n)).toBe(pts);
  });
});

describe("labels", () => {
  it.each([
    [100, "Easy to revive"],
    [70, "Easy to revive"],
    [69, "Hard but possible"],
    [40, "Hard but possible"],
    [39, "Let it rest"],
    [0, "Let it rest"],
  ])("%s -> %s", (score, label) => {
    expect(labelFor(score)).toBe(label);
  });

  it("calls every complete project resting peacefully, whatever the score", () => {
    for (const score of [0, 39, 40, 70, 100]) {
      expect(revivalLabel(score, "complete")).toBe(COMPLETE_LABEL);
      expect(revivalLabel(score, "dead")).toBe(labelFor(score));
      expect(revivalLabel(score, "alive")).toBe(labelFor(score));
    }
  });
});

describe("revivalScore", () => {
  it("has part maximums that add up to 100", () => {
    expect(Object.values(SCORE_MAX).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("scores a healthy project 100", () => {
    const r = revivalScore({
      daysSinceLastRealCommit: 3,
      percentUnansweredIssues: 0,
      activeForkCount: 4,
      hasLicense: true,
      archived: false,
      backlog: 0,
    });
    expect(r).toEqual({
      score: 100,
      label: "Easy to revive",
      breakdown: { recency: 25, issues: 20, forks: 15, license: 10, noBacklog: 15, notArchived: 15 },
    });
  });

  it("scores a dead, archived, unlicensed project with a big backlog 0", () => {
    const r = revivalScore({
      daysSinceLastRealCommit: 4000,
      percentUnansweredIssues: 100,
      activeForkCount: 0,
      hasLicense: false,
      archived: true,
      backlog: 300,
    });
    expect(r.score).toBe(0);
    expect(r.label).toBe("Let it rest");
  });

  it("uses 0 recency and 10 issue points when data is unknown", () => {
    const r = revivalScore({
      daysSinceLastRealCommit: null,
      percentUnansweredIssues: null,
      activeForkCount: 1,
      hasLicense: true,
      archived: false,
      backlog: 2,
    });
    expect(r.breakdown).toEqual({ recency: 0, issues: 10, forks: 5, license: 10, noBacklog: 10, notArchived: 15 });
    expect(r.score).toBe(50);
    expect(r.label).toBe("Hard but possible");
  });

  it("gives a finished project with no backlog a healthy score and the complete label", () => {
    const r = revivalScore(
      { daysSinceLastRealCommit: 1300, percentUnansweredIssues: null, activeForkCount: 0, hasLicense: true, archived: false, backlog: 0 },
      "complete",
    );
    expect(r.breakdown).toEqual({ recency: 6, issues: 10, forks: 0, license: 10, noBacklog: 15, notArchived: 15 });
    expect(r.score).toBe(56);
    expect(r.label).toBe("Complete, resting peacefully");
  });
});
