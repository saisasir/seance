import { describe, expect, it } from "vitest";
import { daysAgo, NOW } from "../../test/fixtures";
import {
  buildCommunityFixes,
  communityReportSchema,
  MAINTAINED_MAX,
  MAINTAINED_MIN_COMMITS,
  MAINTAINED_RECENT_DAYS,
  type CommunityRaw,
  type CommunityVitals,
} from "./communityFixes";
import type { GitHubCompare } from "./schemas";

// Requirements 1, 2 and 4 of .kiro/specs/community-maintained.

const commit = (n: number, date = daysAgo(3)) => ({
  sha: `abc${n}`.padEnd(7, "0"),
  author: { login: "carol", type: "User" },
  commit: { message: `Change ${n}`, author: { name: "carol", date } },
});

export const compareOf = (overrides: Partial<GitHubCompare> = {}): GitHubCompare => {
  const commits = overrides.commits ?? [commit(1), commit(2), commit(3)];
  return {
    status: "ahead",
    ahead_by: commits.length,
    total_commits: commits.length,
    commits,
    files: [{ filename: "src/index.ts", additions: 10, deletions: 2 }],
    ...overrides,
  };
};

const vitalsFor = (forks: { fullName: string; pushedAt: string }[]): CommunityVitals => ({
  owner: "acme",
  repo: "widget",
  status: "dead",
  activeForks: forks.map((f) => ({ ...f, url: `https://github.com/${f.fullName}` })),
  metadata: { defaultBranch: "main" },
});

const build = (forks: { fullName: string; pushedAt: string; compare?: CommunityRaw["forks"][number]["result"] }[]) => {
  const raw: CommunityRaw = {
    pulls: [],
    pullFiles: [],
    forks: forks.map((f) => ({ fullName: f.fullName, result: f.compare ?? { kind: "ok", compare: compareOf({ behind_by: 4 }) } })),
  };
  return buildCommunityFixes(vitalsFor(forks), raw, NOW);
};

describe("community-maintained fork", () => {
  it("lists a recently pushed fork with 3 human commits and a source file", () => {
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10) }]);
    expect(report.maintainedForks).toHaveLength(1);
    const [m] = report.maintainedForks;
    expect(m).toMatchObject({
      id: "FORK-carol/widget",
      fullName: "carol/widget",
      url: "https://github.com/carol/widget",
      commitsAhead: 3,
      humanCommitsAhead: 3,
      behindBy: 4,
      pushedAt: daysAgo(10),
    });
    expect(m?.categories).toContain("source");
    expect(communityReportSchema.safeParse(report).success).toBe(true);
  });

  it("shows behind as unknown (null) when GitHub left it out, never 0", () => {
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10), compare: { kind: "ok", compare: compareOf() } }]);
    expect(report.maintainedForks[0]?.behindBy).toBeNull();
    expect(report.maintainedForks[0]?.summary).toContain("behind: unknown");
  });

  it("does not list a fork with only test, dependency or docs changes", () => {
    for (const filename of ["test/a.test.ts", "package.json", "README.md", ".github/workflows/ci.yml"]) {
      const report = build([
        { fullName: "carol/widget", pushedAt: daysAgo(10), compare: { kind: "ok", compare: compareOf({ files: [{ filename, additions: 1, deletions: 1 }] }) } },
      ]);
      expect(report.maintainedForks).toEqual([]);
    }
  });

  it("does not list a fork with fewer than the minimum human commits", () => {
    const commits = [commit(1), commit(2)];
    expect(commits.length).toBeLessThan(MAINTAINED_MIN_COMMITS);
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10), compare: { kind: "ok", compare: compareOf({ commits }) } }]);
    expect(report.maintainedForks).toEqual([]);
  });

  it("does not count bot commits toward the minimum", () => {
    const bot = (n: number) => ({ ...commit(n), author: { login: "renovate[bot]", type: "Bot" } });
    const report = build([
      { fullName: "carol/widget", pushedAt: daysAgo(10), compare: { kind: "ok", compare: compareOf({ commits: [commit(1), commit(2), bot(3), bot(4)] }) } },
    ]);
    expect(report.maintainedForks).toEqual([]);
  });

  it("does not list a fork pushed more than the recent window ago", () => {
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(MAINTAINED_RECENT_DAYS + 1) }]);
    expect(report.maintainedForks).toEqual([]);
    expect(build([{ fullName: "carol/widget", pushedAt: daysAgo(MAINTAINED_RECENT_DAYS) }]).maintainedForks).toHaveLength(1);
  });

  it("does not list a fork whose compare failed or whose branch is missing", () => {
    for (const compare of [{ kind: "unavailable" }, { kind: "branch-missing" }] as const) {
      const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10), compare }]);
      expect(report.maintainedForks).toEqual([]);
    }
  });

  it("does not list a fork when GitHub left out the file list", () => {
    const { files: _files, ...noFiles } = compareOf();
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10), compare: { kind: "ok", compare: noFiles } }]);
    expect(report.maintainedForks).toEqual([]);
    expect(report.complete).toBe(false);
  });

  it("lists at most 3, the most recent push first", () => {
    const forks = ["a", "b", "c", "d", "e"].map((n, i) => ({ fullName: `${n}/widget`, pushedAt: daysAgo(5 + i * 10) }));
    const report = build(forks.slice().reverse());
    expect(report.maintainedForks).toHaveLength(MAINTAINED_MAX);
    expect(report.maintainedForks.map((m) => m.fullName)).toEqual(["a/widget", "b/widget", "c/widget"]);
  });

  it("keeps findings and the recommendation as they were", () => {
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10) }]);
    expect(report.findings.map((f) => f.id)).toEqual(["FORK-carol/widget"]);
    expect(report.recommendation.kind).toBe("adopt-fork");
  });

  it("never calls a fork a successor, official or a continuation", () => {
    const report = build([{ fullName: "carol/widget", pushedAt: daysAgo(10) }]);
    for (const m of report.maintainedForks) {
      expect(m.summary).not.toMatch(/successor|official|continuation/i);
      expect(m.summary).toContain("not a promise of support");
    }
  });
});
