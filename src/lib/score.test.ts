import { describe, expect, it } from "vitest";
import {
  activityPoints,
  backlogPoints,
  ciPoints,
  closeRatePoints,
  COMPLETE_LABEL,
  forkPoints,
  issuePoints,
  labelFor,
  responsivenessPoints,
  revivalLabel,
  revivalScore,
  SCORE_MAX,
  type ScoreInputs,
} from "./score";

// signal-depth replaced the six-part score with seven parts. Each changed test says what it was.

describe("activityPoints (max 25, from the freshest activity)", () => {
  // Was recencyPoints, from the last human commit only. Same steps.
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
    expect(activityPoints(days)).toBe(pts);
  });
});

describe("issuePoints (max 20: responsiveness 12 plus close rate 8)", () => {
  // Was 0 to 20 from the unanswered share alone, with 10 for unknown.
  it.each([
    [null, 6],
    [0, 12],
    [100, 0],
    [50, 6],
    [25, 9],
  ])("responsiveness: %s%% unanswered -> %s", (pct, pts) => {
    expect(responsivenessPoints(pct)).toBe(pts);
  });

  it.each([
    [null, 4],
    [0, 0],
    [100, 8],
    [50, 4],
    [90, 7],
  ])("close rate: %s%% closed -> %s", (rate, pts) => {
    expect(closeRatePoints(rate)).toBe(pts);
  });

  it("adds the two, and gives half of each part that is unknown", () => {
    expect(issuePoints(0, 100)).toBe(20);
    expect(issuePoints(null, null)).toBe(10);
    expect(issuePoints(100, 0)).toBe(0);
  });
});

describe("forkPoints (max 10)", () => {
  // Was max 15 (5 per fork, up to 3).
  it.each([
    [0, 0],
    [1, 4],
    [2, 7],
    [3, 10],
    [5, 10],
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

describe("ciPoints (max 10)", () => {
  it.each([
    ["passing", 10],
    ["unknown", 5],
    ["failing", 0],
  ] as const)("%s -> %s", (ci, pts) => {
    expect(ciPoints(ci)).toBe(pts);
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

const healthy: ScoreInputs = {
  daysSinceLastActivity: 3,
  percentUnansweredIssues: 0,
  issueCloseRate: 100,
  activeForkCount: 4,
  hasLicense: true,
  archived: false,
  backlog: 0,
  ciStatus: "passing",
};

describe("revivalScore", () => {
  it("has seven part maximums that add up to 100", () => {
    expect(SCORE_MAX).toEqual({ activity: 25, issues: 20, forks: 10, license: 10, noBacklog: 15, notArchived: 10, ci: 10 });
    expect(Object.values(SCORE_MAX).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("scores a healthy project 100", () => {
    expect(revivalScore(healthy)).toEqual({
      score: 100,
      label: "Easy to revive",
      breakdown: { activity: 25, issues: 20, forks: 10, license: 10, noBacklog: 15, notArchived: 10, ci: 10 },
    });
  });

  it("scores a dead, archived, unlicensed project with a big backlog and failing CI 0", () => {
    const r = revivalScore({
      daysSinceLastActivity: 4000,
      percentUnansweredIssues: 100,
      issueCloseRate: 0,
      activeForkCount: 0,
      hasLicense: false,
      archived: true,
      backlog: 300,
      ciStatus: "failing",
    });
    expect(r.score).toBe(0);
    expect(r.label).toBe("Let it rest");
  });

  it("uses 0 activity, half the issue points, and half the CI points when data is unknown", () => {
    // Was: 0 recency and 10 issue points, total 50 with six parts.
    const r = revivalScore({ ...healthy, daysSinceLastActivity: null, percentUnansweredIssues: null, issueCloseRate: null, activeForkCount: 1, backlog: 2, ciStatus: "unknown" });
    expect(r.breakdown).toEqual({ activity: 0, issues: 10, forks: 4, license: 10, noBacklog: 10, notArchived: 10, ci: 5 });
    expect(r.score).toBe(49);
    expect(r.label).toBe("Hard but possible");
  });

  it("gives a finished project with no backlog a healthy score and the complete label", () => {
    // Was 56 with six parts.
    const r = revivalScore(
      { ...healthy, daysSinceLastActivity: 1300, percentUnansweredIssues: null, issueCloseRate: null, activeForkCount: 0, ciStatus: "unknown" },
      "complete",
    );
    expect(r.breakdown).toEqual({ activity: 6, issues: 10, forks: 0, license: 10, noBacklog: 15, notArchived: 10, ci: 5 });
    expect(r.score).toBe(56);
    expect(r.label).toBe("Complete, resting peacefully");
  });
});
