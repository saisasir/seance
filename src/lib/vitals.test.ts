import { describe, expect, it } from "vitest";
import { commitAt, daysAgo, NOW, repoMeta, snapshot } from "../../test/fixtures";
import { vitalSignsSchema } from "./schemas";
import { computeVitalSigns, selectForks, selectIssues, truncateReadme } from "./vitals";

const ref = { owner: "acme", repo: "widget" };

describe("computeVitalSigns", () => {
  it("computes every field from a normal snapshot and passes the schema", () => {
    const v = computeVitalSigns(ref, snapshot(), NOW);
    expect(vitalSignsSchema.safeParse(v).success).toBe(true);
    expect(v.url).toBe("https://github.com/acme/widget");
    expect(v.lastRealCommitDate).toBe(daysAgo(10));
    expect(v.daysSinceLastRealCommit).toBe(10);
    expect(v.percentUnansweredIssues).toBe(25);
    expect(v.activeForkCount).toBe(1);
    expect(v.hasLicense).toBe(true);
    expect(v.archived).toBe(false);
    // closedPullRequests is new in signal-depth.
    expect(v.samples).toEqual({ commits: 3, commitLimitReached: false, botCommits: 0, issues: 4, forks: 2, closedPullRequests: 0 });
    expect(v.metadata.description).toBe("A tiny widget toolkit.");
    expect(v.recentIssueTitles).toEqual([
      "Crash on startup",
      "Docs link is broken",
      "Support Node 22",
      "Memory leak in parser",
    ]);
    expect(v.commitsPerYear).toEqual([
      { year: 2022, commits: 0 },
      { year: 2023, commits: 0 },
      { year: 2024, commits: 0 },
      { year: 2025, commits: 1 },
      { year: 2026, commits: 2 },
    ]);
    // Was 75 with six parts. signal-depth: activity 25 + issues (round(75 * 0.12) = 9, plus 4 for an unknown close
    // rate) 13 + forks 4 + license 10 + backlog of 7 = 5 + not archived 10 + CI unknown 5 = 72.
    expect(v.revival).toEqual({
      score: 72,
      label: "Easy to revive",
      breakdown: { activity: 25, issues: 13, forks: 4, license: 10, noBacklog: 5, notArchived: 10, ci: 5 },
    });
    expect(v.status).toBe("alive");
    expect(v.backlog).toEqual({ openIssues: 6, openPullRequests: 1, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: 20 });
    expect(v.readmeSignal).toBe("none");
    expect(v.renamedFrom).toBeNull();
    expect(v.forkOf).toBeNull();
  });

  it("returns null instead of guessing when there are no commits", () => {
    const v = computeVitalSigns(ref, snapshot({ commits: [] }), NOW);
    expect(v.lastRealCommitDate).toBeNull();
    expect(v.daysSinceLastRealCommit).toBeNull();
    expect(v.commitsPerYear.every((y) => y.commits === 0)).toBe(true);
    // Was breakdown.recency. With no release or merged pull request either, there is no activity at all.
    expect(v.revival.breakdown.activity).toBe(0);
    expect(v.activitySource).toBe("none");
  });

  it("returns null percentUnansweredIssues when no issues were sampled", () => {
    const v = computeVitalSigns(ref, snapshot({ issues: [] }), NOW);
    expect(v.percentUnansweredIssues).toBeNull();
    expect(v.revival.breakdown.issues).toBe(10);
  });

  it("uses the latest date even when commits are out of order, preferring committer date", () => {
    const commits = [
      commitAt(daysAgo(300)),
      { commit: { author: { date: daysAgo(900) }, committer: { date: daysAgo(5) } } },
      { commit: { author: null, committer: null } },
    ];
    const v = computeVitalSigns(ref, snapshot({ commits }), NOW);
    expect(v.daysSinceLastRealCommit).toBe(5);
  });

  it("clamps future commit dates to 0 days", () => {
    const v = computeVitalSigns(ref, snapshot({ commits: [commitAt(daysAgo(-3))] }), NOW);
    expect(v.daysSinceLastRealCommit).toBe(0);
  });

  it("counts forks pushed exactly 365 days ago as active, older or unknown as inactive", () => {
    const forks = [
      { full_name: "a/exact", pushed_at: daysAgo(365) },
      { full_name: "b/old", pushed_at: daysAgo(366) },
      { full_name: "c/never", pushed_at: null },
    ];
    const v = computeVitalSigns(ref, snapshot({ forks }), NOW);
    expect(v.activeForkCount).toBe(1);
    expect(v.activeForks).toEqual([{ fullName: "a/exact", url: "https://github.com/a/exact", pushedAt: daysAgo(365) }]);
  });

  it("lists active forks as GitHub links, most recently pushed first", () => {
    const forks = [
      { full_name: "x/older", pushed_at: daysAgo(100) },
      { full_name: "y/newest", pushed_at: daysAgo(2) },
      { full_name: "z/stale", pushed_at: daysAgo(800) },
    ];
    const v = computeVitalSigns(ref, snapshot({ forks }), NOW);
    expect(v.activeForks.map((f) => f.url)).toEqual(["https://github.com/y/newest", "https://github.com/x/older"]);
    expect(v.activeForkCount).toBe(v.activeForks.length);
  });

  it("keeps at most 15 issue titles", () => {
    const issues = Array.from({ length: 30 }, (_, i) => ({ title: `Issue ${i}`, comments: 1 }));
    const v = computeVitalSigns(ref, snapshot({ issues }), NOW);
    expect(v.recentIssueTitles).toEqual(Array.from({ length: 15 }, (_, i) => `Issue ${i}`));
    expect(v.samples.issues).toBe(30);
  });

  it("flags a full 100-commit sample", () => {
    const commits = Array.from({ length: 100 }, (_, i) => commitAt(daysAgo(i)));
    expect(computeVitalSigns(ref, snapshot({ commits }), NOW).samples.commitLimitReached).toBe(true);
  });

  it("reports archived and missing license", () => {
    const v = computeVitalSigns(ref, snapshot({ repo: repoMeta({ archived: true, license: null }) }), NOW);
    expect(v.archived).toBe(true);
    expect(v.hasLicense).toBe(false);
    expect(v.metadata.license).toBeNull();
    expect(v.revival.breakdown.license).toBe(0);
    expect(v.revival.breakdown.notArchived).toBe(0);
  });
});

describe("snapshot helpers", () => {
  it("selectIssues drops pull requests and keeps 30", () => {
    const items = Array.from({ length: 50 }, (_, i) =>
      i % 2 === 0 ? { title: `pr ${i}`, comments: i, pull_request: { url: "x" } } : { title: `issue ${i}`, comments: i },
    );
    const picked = selectIssues(items);
    expect(picked).toHaveLength(25);
    expect(picked.every((i) => i.pull_request === undefined)).toBe(true);
    expect(selectIssues(Array.from({ length: 40 }, () => ({ title: "t", comments: 0 })))).toHaveLength(30);
  });

  it("selectForks keeps the 5 most recently pushed, unknown dates last", () => {
    const forks = [null, 50, 3, 900, 10, 200, 1].map((d, i) => ({
      full_name: `user${i}/repo`,
      pushed_at: d === null ? null : daysAgo(d),
    }));
    expect(selectForks(forks).map((f) => f.pushed_at)).toEqual([1, 3, 10, 50, 200].map((d) => daysAgo(d)));
  });

  it("truncateReadme cuts at 6000 characters", () => {
    expect(truncateReadme("short")).toEqual({ text: "short", truncated: false });
    const long = truncateReadme("x".repeat(6001));
    expect(long.text).toHaveLength(6000);
    expect(long.truncated).toBe(true);
    expect(truncateReadme("x".repeat(6000)).truncated).toBe(false);
  });
});
