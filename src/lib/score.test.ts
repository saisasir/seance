import { describe, expect, it } from "vitest";
import { forkPoints, issuePoints, labelFor, recencyPoints, revivalScore } from "./score";

describe("recencyPoints", () => {
  it.each([
    [0, 40],
    [180, 40],
    [181, 30],
    [365, 30],
    [366, 20],
    [730, 20],
    [731, 10],
    [1460, 10],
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

describe("labelFor", () => {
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
});

describe("revivalScore", () => {
  it("scores a healthy project 100", () => {
    const r = revivalScore({
      daysSinceLastCommit: 3,
      percentUnansweredIssues: 0,
      activeForkCount: 4,
      hasLicense: true,
      archived: false,
    });
    expect(r).toEqual({
      score: 100,
      label: "Easy to revive",
      breakdown: { recency: 40, issues: 20, forks: 15, license: 10, notArchived: 15 },
    });
  });

  it("scores a dead, archived, unlicensed project 0", () => {
    const r = revivalScore({
      daysSinceLastCommit: 4000,
      percentUnansweredIssues: 100,
      activeForkCount: 0,
      hasLicense: false,
      archived: true,
    });
    expect(r.score).toBe(0);
    expect(r.label).toBe("Let it rest");
  });

  it("uses 0 recency and 10 issue points when data is unknown", () => {
    const r = revivalScore({
      daysSinceLastCommit: null,
      percentUnansweredIssues: null,
      activeForkCount: 1,
      hasLicense: true,
      archived: false,
    });
    expect(r.breakdown).toEqual({ recency: 0, issues: 10, forks: 5, license: 10, notArchived: 15 });
    expect(r.score).toBe(40);
    expect(r.label).toBe("Hard but possible");
  });
});
