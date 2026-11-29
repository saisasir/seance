import { describe, expect, it } from "vitest";
import { botCommitAt, commitAt, daysAgo, NOW, repoMeta, snapshot } from "../../test/fixtures";
import { vitalSignsSchema } from "./schemas";
import { computeVitalSigns, isBotCommit } from "./vitals";

const ref = { owner: "acme", repo: "widget" };
const vitals = (...args: Parameters<typeof snapshot>) => {
  const v = computeVitalSigns(ref, snapshot(...args), NOW);
  expect(vitalSignsSchema.safeParse(v).success).toBe(true);
  return v;
};

const unansweredIssues = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Help ${i}`, comments: 0 }));

describe("bot commits", () => {
  it.each([
    ["type Bot", commitAt(daysAgo(1), { login: "renovate", type: "Bot" }), true],
    ["login ending in [bot]", commitAt(daysAgo(1), { login: "github-actions[bot]", type: "User" }), true],
    ["no linked account, git name ending in [bot]", { author: null, commit: { author: { date: daysAgo(1), name: "dependabot[bot]" }, committer: null } }, true],
    ["a human", commitAt(daysAgo(1)), false],
    ["a human named bot", commitAt(daysAgo(1), { login: "robot-builder", type: "User" }), false],
  ])("%s -> %s", (_name, commit, expected) => {
    expect(isBotCommit(commit)).toBe(expected);
  });

  it("a recent bot-only commit does not revive a dead repository", () => {
    const v = vitals({
      commits: [botCommitAt(daysAgo(3)), botCommitAt(daysAgo(9), "github-actions[bot]"), commitAt(daysAgo(1000))],
      issues: unansweredIssues(10),
    });
    expect(v.daysSinceLastRealCommit).toBe(1000);
    expect(v.lastRealCommitDate).toBe(daysAgo(1000));
    expect(v.samples.botCommits).toBe(2);
    expect(v.samples.commits).toBe(3);
    expect(v.status).toBe("dead");
    expect(v.commitsPerYear).toEqual(vitals({ commits: [commitAt(daysAgo(1000))], issues: unansweredIssues(10) }).commitsPerYear);
    expect(v.commitsPerYear.reduce((a, y) => a + y.commits, 0)).toBe(1);
    // Was breakdown.recency (renamed to activity in signal-depth). Same steps, same 6 points.
    expect(v.revival.breakdown.activity).toBe(6);
  });
});

describe("status in VitalSigns", () => {
  it("calls a quiet repository with no backlog complete, however old the last commit", () => {
    const v = vitals({
      repo: repoMeta({ open_issues_count: 0, pushed_at: daysAgo(4000) }),
      commits: [commitAt(daysAgo(4000))],
      issues: unansweredIssues(20),
      pulls: [],
    });
    expect(v.status).toBe("complete");
    expect(v.revival.label).toBe("Complete, resting peacefully");
    expect(v.revival.breakdown.noBacklog).toBe(15);
    expect(v.statusReasons.join(" ")).toContain("no open issues or pull requests");
  });

  it("calls an archived repository dead even with fresh commits", () => {
    const v = vitals({ repo: repoMeta({ archived: true }) });
    expect(v.status).toBe("dead");
    expect(v.statusReasons[0]).toContain("archived");
  });

  it("reads the README: deprecated is dead, and a moved project names its new home only as a link", () => {
    // The last human commit is over a year old. With a recent one, a deprecated README is alive
    // (deprecated-signal-precision).
    const deprecated = vitals({ commits: [commitAt(daysAgo(800))], readme: { text: "# widget\n\nThis package is deprecated.", truncated: false } });
    expect(deprecated.readmeSignal).toBe("deprecated");
    expect(deprecated.status).toBe("dead");

    // The last human commit is over a year old. With a recent one, a moved README is alive (readme-signal-precision).
    const moved = vitals({
      commits: [commitAt(daysAgo(800))],
      readme: { text: "# widget\n\nThis project has moved to https://github.com/acme-labs/widget-next.", truncated: false },
    });
    expect(moved.readmeSignal).toBe("moved");
    expect(moved.status).toBe("dead");
    expect(moved.movedTo).toEqual({ fullName: "acme-labs/widget-next", url: "https://github.com/acme-labs/widget-next" });
    expect(moved.statusReasons.join(" ")).not.toContain("acme-labs");
  });

  it("measures the pull request backlog from the oldest open pull request", () => {
    const pulls = [{ created_at: daysAgo(900) }, { created_at: daysAgo(400) }, { created_at: daysAgo(30) }];
    const v = vitals({ repo: repoMeta({ open_issues_count: 10 }), pulls, commits: [commitAt(daysAgo(800))] });
    expect(v.backlog).toEqual({ openIssues: 7, openPullRequests: 3, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: 900 });
    expect(v.status).toBe("dead");
  });

  it("flags a full page of 100 open pull requests", () => {
    const pulls = Array.from({ length: 100 }, (_, i) => ({ created_at: daysAgo(i + 1) }));
    const v = vitals({ repo: repoMeta({ open_issues_count: 150 }), pulls });
    expect(v.backlog.pullRequestLimitReached).toBe(true);
    expect(v.backlog.openIssues).toBe(50);
  });
});

describe("renames and forks", () => {
  it("shows the canonical name and remembers the requested one after a rename", () => {
    const v = computeVitalSigns({ owner: "zeit", repo: "next.js" }, snapshot({ repo: repoMeta({ full_name: "vercel/next.js" }) }), NOW);
    expect(v.owner).toBe("vercel");
    expect(v.repo).toBe("next.js");
    expect(v.url).toBe("https://github.com/vercel/next.js");
    expect(v.renamedFrom).toBe("zeit/next.js");
  });

  it("does not call a change in letter case a rename, and uses GitHub's casing", () => {
    const v = computeVitalSigns({ owner: "ACME", repo: "Widget" }, snapshot(), NOW);
    expect(v.renamedFrom).toBeNull();
    expect(`${v.owner}/${v.repo}`).toBe("acme/widget");
  });

  it("links a fork to its parent and the root of the network", () => {
    const v = vitals({
      repo: repoMeta({ fork: true, parent: { full_name: "upstream/widget" }, source: { full_name: "origin/widget" } }),
    });
    expect(v.forkOf).toEqual({
      parent: { fullName: "upstream/widget", url: "https://github.com/upstream/widget" },
      source: { fullName: "origin/widget", url: "https://github.com/origin/widget" },
    });
  });
});
