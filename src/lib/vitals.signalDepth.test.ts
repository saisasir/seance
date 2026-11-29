import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { botCommitAt, commitAt, daysAgo, NOW, repoMeta, snapshot } from "../../test/fixtures";
import { vitalSignsSchema, type GitHubCommit, type GitHubWorkflowRun } from "./schemas";
import { ciStatusFrom, commitTrendFrom, computeVitalSigns, distinctContributors, issueCloseRate, lastHumanMerge } from "./vitals";

const ref = { owner: "acme", repo: "widget" };
const vitals = (...args: Parameters<typeof snapshot>) => {
  const v = computeVitalSigns(ref, snapshot(...args), NOW);
  const parsed = vitalSignsSchema.safeParse(v);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  return v;
};

const run = (conclusion: string | null, days: number): GitHubWorkflowRun => ({
  status: "completed",
  conclusion,
  head_branch: "main",
  created_at: daysAgo(days),
});
const human = (login: string) => ({ login, type: "User" });
const issue = (state: "open" | "closed", comments = 1) => ({ title: "x", comments, state });

/** Old commits, nothing else: the shape of a repository that only ships through releases or merges. */
const oldCommits = { commits: [commitAt(daysAgo(1500)), commitAt(daysAgo(1600))] };
const piledUp = {
  repo: repoMeta({ open_issues_count: 40, pushed_at: daysAgo(1500) }),
  issues: Array.from({ length: 30 }, () => issue("open", 0)),
  pulls: [],
};

describe("activity beyond commits", () => {
  it("is alive with old commits and a release last month, and records the release", () => {
    const v = vitals({ ...oldCommits, release: { published_at: daysAgo(30) } });
    expect(v.status).toBe("alive");
    expect(v.activitySource).toBe("release");
    expect(v.lastReleaseDate).toBe(daysAgo(30));
    expect(v.daysSinceLastRelease).toBe(30);
    expect(v.daysSinceLastActivity).toBe(30);
    expect(v.revival.breakdown.activity).toBe(25);
  });

  it("is alive with old commits and a human merge last month", () => {
    const v = vitals({ ...oldCommits, closedPulls: [{ merged_at: daysAgo(25), user: human("alice") }] });
    expect(v.status).toBe("alive");
    expect(v.activitySource).toBe("merged-pr");
    expect(v.lastMergedPullRequestDate).toBe(daysAgo(25));
  });

  it("ignores merges of pull requests a bot opened, and closed-unmerged ones", () => {
    const pulls = [
      { merged_at: daysAgo(2), user: { login: "dependabot[bot]", type: "Bot" } },
      { merged_at: daysAgo(3), user: { login: "renovate[bot]", type: "User" } },
      { merged_at: null, user: human("bob") },
      { merged_at: daysAgo(900), user: human("carol") },
    ];
    expect(lastHumanMerge(pulls)?.toISOString()).toBe(daysAgo(900));
    const v = vitals({ ...oldCommits, closedPulls: pulls });
    // The human merge 900 days ago is the freshest activity, and it is too old to make the repository alive.
    expect(v.daysSinceLastMergedPullRequest).toBe(900);
    expect(v.activitySource).toBe("merged-pr");
    expect(v.status).not.toBe("alive");
  });

  it("uses no date for a release without published_at", () => {
    const v = vitals({ ...oldCommits, release: { published_at: null } });
    expect(v.lastReleaseDate).toBeNull();
    expect(v.activitySource).toBe("commit");
  });
});

describe("quiet repositories", () => {
  it("is dead with old everything, piled-up issues, and failing CI", () => {
    const v = vitals({ ...oldCommits, ...piledUp, ciRuns: [run("failure", 1400), run("timed_out", 1401)] });
    expect(v.ciStatus).toBe("failing");
    expect(v.status).toBe("dead");
    expect(v.revival.breakdown.ci).toBe(0);
  });

  it("is complete with old everything and one warning sign only", () => {
    // Two contributors and a steady trend in the old windows would be needed to avoid long silence, which is
    // impossible with commits this old, so the one warning here is long silence and the backlog is clean.
    const v = vitals({ ...oldCommits, repo: repoMeta({ open_issues_count: 2 }), pulls: [], issues: [issue("closed"), issue("closed")] });
    expect(v.status).toBe("complete");
    expect(v.statusReasons[0]).toContain("only one warning sign");
  });

  it("is complete with a warning when the only sign is a deprecated README on a repository quiet for 400 days", () => {
    const v = vitals({
      commits: [commitAt(daysAgo(400), human("alice")), commitAt(daysAgo(420), human("bob")), commitAt(daysAgo(430), human("alice"))],
      repo: repoMeta({ open_issues_count: 3 }),
      pulls: [],
      readme: { text: "# widget\n\nThis project is deprecated.", truncated: false },
    });
    expect(v.readmeSignal).toBe("deprecated");
    expect(v.status).toBe("complete");
    expect(v.statusReasons).toContain("The README says the project is deprecated or no longer maintained.");
  });
});

describe("CI", () => {
  it.each<[string, GitHubWorkflowRun[], string]>([
    ["no runs", [], "unknown"],
    ["the latest passed", [run("success", 1), run("failure", 2)], "passing"],
    ["the two latest failed", [run("failure", 1), run("startup_failure", 2), run("success", 3)], "failing"],
    ["only one failure", [run("failure", 1)], "unknown"],
    ["a failure after a success", [run("failure", 1), run("success", 2)], "unknown"],
    ["cancelled runs are skipped", [run("cancelled", 1), run("skipped", 2), run("success", 3)], "passing"],
    ["cancelled between two failures", [run("failure", 1), run("cancelled", 2), run("failure", 3)], "failing"],
    ["neutral only", [run("neutral", 1)], "unknown"],
  ])("%s -> %s", (_name, runs, expected) => {
    expect(ciStatusFrom(runs, NOW).ciStatus).toBe(expected);
  });

  it("sorts runs by date before reading them", () => {
    expect(ciStatusFrom([run("failure", 9), run("success", 1), run("failure", 8)], NOW)).toEqual({ ciStatus: "passing", daysSinceLatestCiRun: 1 });
  });
});

describe("contributors, trend, and close rate", () => {
  it("counts distinct human authors in the last 365 days, by login or git name", () => {
    const commits: GitHubCommit[] = [
      commitAt(daysAgo(1), human("Alice")),
      commitAt(daysAgo(2), human("alice")),
      commitAt(daysAgo(3), human("bob")),
      { author: null, commit: { author: { date: daysAgo(4), name: "Carol" }, committer: { date: daysAgo(4) } } },
      botCommitAt(daysAgo(5)),
      commitAt(daysAgo(400), human("dave")),
    ];
    expect(distinctContributors(commits, NOW)).toBe(3);
  });

  it.each<[string, number[], string]>([
    ["more commits this year", [1, 2, 3, 4, 5, 400], "growing"],
    ["about the same", [1, 2, 3, 400, 401, 402], "steady"],
    ["fewer this year", [1, 400, 401, 402, 403], "declining"],
    ["fewer than 3 commits in two years", [1, 400], "unknown"],
    ["nothing in two years", [800, 900, 1000], "unknown"],
  ])("trend: %s -> %s", (_name, days, expected) => {
    expect(commitTrendFrom(days.map((d) => commitAt(daysAgo(d))), NOW)).toBe(expected);
  });

  it("is unknown when the sample is full and does not reach back 24 months", () => {
    const full = Array.from({ length: 100 }, (_, i) => commitAt(daysAgo(i * 5)));
    expect(commitTrendFrom(full, NOW)).toBe("unknown");
    const reachesBack = [...Array.from({ length: 99 }, (_, i) => commitAt(daysAgo(i))), commitAt(daysAgo(800))];
    expect(commitTrendFrom(reachesBack, NOW)).toBe("growing");
  });

  it("gives the close rate from 5 or more sampled issues", () => {
    expect(issueCloseRate([issue("closed"), issue("closed"), issue("open"), issue("open"), issue("open")])).toBe(40);
    expect(issueCloseRate([issue("closed"), issue("closed"), issue("open"), issue("open")])).toBeNull();
    expect(issueCloseRate([issue("closed"), issue("closed"), issue("open"), issue("open"), { title: "x", comments: 0 }])).toBeNull();
  });
});

describe("unavailable signals", () => {
  it("records which optional requests GitHub did not answer, and shows them as unavailable evidence", () => {
    const v = vitals({ unavailable: ["ci", "release"] });
    expect(v.unavailableSignals).toEqual(["ci", "release"]);
    expect(v.statusEvidence.find((e) => e.signal === "ci")?.value).toBe("unavailable");
    expect(v.statusEvidence.find((e) => e.signal === "lastRelease")?.value).toBe("unavailable");
  });
});

describe("P8: bot-only commits never change contributors, trend, or the freshest human commit", () => {
  const DAY_MS = 86_400_000;
  const dateWithin = (days: number) => fc.integer({ min: 0, max: days }).map((d) => new Date(NOW.getTime() - d * DAY_MS).toISOString());
  const person = fc.constantFrom("alice", "bob", "carol", "dave");
  const humanCommit = fc.tuple(dateWithin(1200), person).map(([d, login]) => commitAt(d, human(login)));
  const botCommit = fc
    .tuple(dateWithin(1200), fc.constantFrom("dependabot[bot]", "renovate[bot]", "github-actions[bot]"), fc.boolean())
    .map(([date, login, typed]): GitHubCommit =>
      typed ? botCommitAt(date, login) : { author: null, commit: { author: { date, name: login }, committer: { date } } },
    );

  it("holds while the sample stays under the 100-commit limit", () => {
    fc.assert(
      fc.property(fc.array(humanCommit, { maxLength: 40 }), fc.array(botCommit, { minLength: 1, maxLength: 40 }), fc.nat(), (humans, bots, seed) => {
        const mixed = [...humans];
        bots.forEach((b, i) => mixed.splice((seed + i * 7) % (mixed.length + 1), 0, b));
        const without = computeVitalSigns(ref, snapshot({ commits: humans }), NOW);
        const withBots = computeVitalSigns(ref, snapshot({ commits: mixed }), NOW);
        expect(withBots.distinctContributors12m).toBe(without.distinctContributors12m);
        expect(withBots.commitTrend).toBe(without.commitTrend);
        expect(withBots.lastRealCommitDate).toBe(without.lastRealCommitDate);
        expect(withBots.daysSinceLastActivity).toBe(without.daysSinceLastActivity);
      }),
    );
  });
});
