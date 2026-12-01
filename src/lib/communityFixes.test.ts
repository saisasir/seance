import { describe, expect, it } from "vitest";
import { daysAgo, NOW } from "../../test/fixtures";
import {
  buildCommunityFixes,
  communityReportSchema,
  describeChange,
  fileCategory,
  isMeaningful,
  pickCandidatePulls,
  whyItMatters,
  type CommunityRaw,
  type CommunityVitals,
} from "./communityFixes";
import type { GitHubChangedFile, GitHubCompare, GitHubOpenPull } from "./schemas";

const file = (filename: string, additions = 10, deletions = 2): GitHubChangedFile => ({ filename, additions, deletions });

const pull = (number: number, overrides: Partial<GitHubOpenPull> = {}): GitHubOpenPull => ({
  number,
  title: `Pull ${number}`,
  user: { login: `dev${number}`, type: "User" },
  draft: false,
  created_at: daysAgo(100),
  updated_at: daysAgo(number),
  ...overrides,
});

const commit = (message: string, date: string, login = "carol", type = "User"): GitHubCompare["commits"][number] => ({
  sha: `${message}-${date}`,
  author: { login, type },
  commit: { message, author: { name: login, date } },
});

const compare = (overrides: Partial<GitHubCompare> = {}): GitHubCompare => ({
  status: "diverged",
  ahead_by: 3,
  total_commits: 3,
  commits: [commit("Fix crash on Node 22", daysAgo(60)), commit("Add types", daysAgo(50)), commit("Bump deps", daysAgo(40))],
  files: [file("lib/index.js"), file("package.json")],
  ...overrides,
});

const vitals = (overrides: Partial<CommunityVitals> = {}): CommunityVitals => ({
  owner: "acme",
  repo: "widget",
  status: "dead",
  activeForks: [
    { fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(40) },
    { fullName: "dan/widget", url: "https://github.com/dan/widget", pushedAt: daysAgo(10) },
  ],
  metadata: { defaultBranch: "main" },
  ...overrides,
});

const raw = (overrides: Partial<CommunityRaw> = {}): CommunityRaw => ({
  pulls: [],
  pullFiles: [],
  forks: [],
  ...overrides,
});

describe("fileCategory", () => {
  it.each([
    ["src/index.ts", "source"],
    ["lib/parser.py", "source"],
    ["src/index.test.ts", "tests"],
    ["test/parser.js", "tests"],
    ["pkg/server_test.go", "tests"],
    ["tests/test_parser.py", "tests"],
    ["package.json", "dependencies"],
    ["docs/package.json", "dependencies"],
    ["requirements-dev.txt", "dependencies"],
    ["yarn.lock", "dependencies"],
    ["README.md", "docs"],
    ["docs/guide.js", "docs"],
    ["LICENSE", "docs"],
    ["assets/logo.png", "docs"],
    [".github/workflows/ci.yml", "ci"],
    [".travis.yml", "ci"],
    [".gitignore", "other"],
    ["Makefile", "other"],
    // Source files whose names start like docs files stay source (test-reviewer finding).
    ["lib/history.js", "source"],
    ["src/notice.ts", "source"],
    ["src/authors.ts", "source"],
    ["lib/readmeParser.js", "source"],
    ["CHANGELOG.md", "docs"],
    ["LICENSE-MIT", "docs"],
    ["CONTRIBUTING", "docs"],
    ["src/__tests__/a.js", "tests"],
    ["src/a.spec.ts", "tests"],
    [".circleci/config.yml", "ci"],
    ["Jenkinsfile", "ci"],
    ["go.mod", "dependencies"],
    ["Cargo.toml", "dependencies"],
  ] as const)("%s is %s", (path, expected) => {
    expect(fileCategory(path)).toBe(expected);
  });
});

describe("isMeaningful", () => {
  it("is false for docs, CI and config only", () => {
    expect(isMeaningful([file("README.md"), file(".github/workflows/ci.yml"), file(".editorconfig")])).toBe(false);
  });
  it("is true when one source, test or dependency file is included", () => {
    expect(isMeaningful([file("README.md"), file("src/a.ts")])).toBe(true);
    expect(isMeaningful([file("package-lock.json")])).toBe(true);
    expect(isMeaningful([file("test/a.js")])).toBe(true);
  });
  it("is false for no files", () => {
    expect(isMeaningful([])).toBe(false);
  });
});

describe("describeChange", () => {
  it("counts files by category, names source folders, and totals lines", () => {
    expect(describeChange([file("lib/a.js", 5, 1), file("lib/b.js", 5, 1), file("package.json", 2, 2)], false)).toBe(
      "Changes 2 source files in lib/ and 1 dependency file (+12, -4 lines).",
    );
  });
  it("says when GitHub cut the list short", () => {
    expect(describeChange([file("a.js")], true)).toContain("GitHub listed only the first 1 files.");
  });
});

describe("whyItMatters", () => {
  it("uses whole words from titles, not parts of words", () => {
    expect(whyItMatters(["source"], ["Prefix the output"])).toEqual(["Changes the code itself."]);
    expect(whyItMatters(["source"], ["Fix memory leak"])).toEqual(["Mentions a bug fix in its title or commits."]);
  });
  it("gives the dependency and test reasons when no keyword matches", () => {
    expect(whyItMatters(["source", "tests", "dependencies"], ["Refactor"])).toEqual([
      "Updates dependencies, which often fixes install or security problems.",
      "Adds or changes tests.",
    ]);
  });

  it("adds security, compatibility, dependency and test reasons, capped at 3", () => {
    const reasons = whyItMatters(["source", "tests", "dependencies"], ["Fix CVE-2024-1 and support Node 22"]);
    expect(reasons).toEqual([
      "Mentions a security fix in its title or commits.",
      "Mentions a bug fix in its title or commits.",
      "Mentions compatibility or upgrade work in its title or commits.",
    ]);
  });
});

describe("pickCandidatePulls", () => {
  it("drops drafts and bots, keeps the 5 most recently updated", () => {
    const pulls = [
      pull(1, { draft: true }),
      pull(2, { user: { login: "dependabot[bot]", type: "Bot" } }),
      pull(3, { user: { login: "renovate", type: "Bot" } }),
      ...[4, 5, 6, 7, 8, 9].map((n) => pull(n)),
    ];
    expect(pickCandidatePulls(pulls).map((p) => p.number)).toEqual([4, 5, 6, 7, 8]);
  });
});

describe("buildCommunityFixes", () => {
  it("lists meaningful pull requests and forks with links built by code", () => {
    const report = buildCommunityFixes(
      vitals(),
      raw({
        pulls: [pull(12, { title: "Fix crash on Node 22" }), pull(13, { title: "Typo in README" })],
        pullFiles: [
          { number: 12, files: [file("src/index.js"), file("test/index.js")] },
          { number: 13, files: [file("README.md")] },
        ],
        forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: compare() } }],
      }),
      NOW,
    );
    expect(communityReportSchema.safeParse(report).success).toBe(true);
    expect(report.findings.map((f) => f.id)).toEqual(["PR-12", "FORK-carol/widget"]);
    expect(report.findings[0]?.url).toBe("https://github.com/acme/widget/pull/12");
    expect(report.findings[1]?.url).toBe("https://github.com/carol/widget");
    expect(report.findings[1]?.commitMessages).toEqual(["Bump deps", "Add types", "Fix crash on Node 22"]);
    expect(report.findings[1]?.dateKind).toBe("last-commit");
    expect(report.findings[1]?.date).toBe(daysAgo(40));
    expect(report.pulls).toEqual({ available: true, sampled: 2, candidates: 2, checked: 2 });
    expect(report.forks.compared).toEqual(["carol/widget"]);
  });

  it("does not list a fork whose commits are all by bots", () => {
    const bots = compare({ commits: [commit("Bump x", daysAgo(5), "dependabot[bot]", "Bot")], ahead_by: 1 });
    const report = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: bots } }] }), NOW);
    expect(report.findings).toEqual([]);
    expect(report.forks.compared).toEqual(["carol/widget"]);
  });

  it("does not list a docs-only fork", () => {
    const docs = compare({ files: [file("README.md"), file("docs/a.md")] });
    const report = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: docs } }] }), NOW);
    expect(report.findings).toEqual([]);
  });

  it("uses the push date when not every commit ahead was read", () => {
    const partial = compare({ ahead_by: 40 });
    const report = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: partial } }] }), NOW);
    expect(report.findings[0]?.dateKind).toBe("last-push");
    expect(report.findings[0]?.date).toBe(daysAgo(40));
    expect(report.findings[0]?.commitsAhead).toBe(40);
    expect(report.findings[0]?.commitsRead).toBe(3);
  });

  it("lists items GitHub did not answer as not checked, never as findings", () => {
    const report = buildCommunityFixes(
      vitals(),
      raw({
        pulls: [pull(12)],
        pullFiles: [{ number: 12, files: null }],
        forks: [
          { fullName: "carol/widget", result: { kind: "unavailable" } },
          { fullName: "dan/widget", result: { kind: "branch-missing" } },
        ],
      }),
      NOW,
    );
    expect(report.findings).toEqual([]);
    expect(report.notChecked).toEqual([
      { id: "PR-12", reason: "unavailable" },
      { id: "FORK-carol/widget", reason: "unavailable" },
      { id: "FORK-dan/widget", reason: "branch-missing" },
    ]);
    // Part of the sample went unanswered, so "none found" would be a guess.
    expect(report.complete).toBe(false);
    expect(report.recommendation.kind).toBe("unknown");
  });

  it("says none found only when every part answered", () => {
    const report = buildCommunityFixes(vitals(), raw({ pulls: [], forks: [{ fullName: "dan/widget", result: { kind: "branch-missing" } }] }), NOW);
    expect(report.complete).toBe(true);
    expect(report.recommendation.kind).toBe("none");
  });

  it("treats a compare with no file list as not checked, not as no changes", () => {
    const { files: _files, ...noFiles } = compare();
    const report = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: noFiles } }] }), NOW);
    expect(report.findings).toEqual([]);
    expect(report.notChecked).toEqual([{ id: "FORK-carol/widget", reason: "unavailable" }]);
    expect(report.complete).toBe(false);
  });

  it("orders forks by human commits ahead, then by newest commit", () => {
    const withCommits = (n: number, newestDays: number) =>
      compare({
        ahead_by: n,
        total_commits: n,
        commits: Array.from({ length: n }, (_, i) => commit(`c${i}`, daysAgo(newestDays + i))),
      });
    const report = buildCommunityFixes(
      vitals(),
      raw({
        forks: [
          { fullName: "a/widget", result: { kind: "ok", compare: withCommits(2, 5) } },
          { fullName: "b/widget", result: { kind: "ok", compare: withCommits(5, 50) } },
          { fullName: "c/widget", result: { kind: "ok", compare: withCommits(2, 1) } },
        ],
      }),
      NOW,
    );
    expect(report.findings.map((f) => f.id)).toEqual(["FORK-b/widget", "FORK-c/widget", "FORK-a/widget"]);
  });

  it("marks file lists that hit GitHub's limit as cut short", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => file(`src/f${i}.js`));
    const at = buildCommunityFixes(vitals(), raw({ pulls: [pull(1)], pullFiles: [{ number: 1, files: many(100) }] }), NOW);
    const under = buildCommunityFixes(vitals(), raw({ pulls: [pull(1)], pullFiles: [{ number: 1, files: many(99) }] }), NOW);
    expect(at.findings[0]?.files.truncated).toBe(true);
    expect(under.findings[0]?.files.truncated).toBe(false);
    const fork = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: compare({ files: many(300) }) } }] }), NOW);
    expect(fork.findings[0]?.files.truncated).toBe(true);
  });

  it("shows only the first line of a commit message, cut to 120 characters", () => {
    const long = `${"x".repeat(200)}\nsecond line`;
    const c = compare({ ahead_by: 1, total_commits: 1, commits: [commit(long, daysAgo(3))] });
    const report = buildCommunityFixes(vitals(), raw({ forks: [{ fullName: "carol/widget", result: { kind: "ok", compare: c } }] }), NOW);
    const [message] = report.findings[0]?.commitMessages ?? [];
    expect(message).toHaveLength(120);
    expect(message).not.toContain("second line");
  });

  it("marks pull requests unavailable when the list failed", () => {
    const report = buildCommunityFixes(vitals(), raw({ pulls: null }), NOW);
    expect(report.pulls).toEqual({ available: false, sampled: 0, candidates: 0, checked: 0 });
  });
});

describe("recommendation", () => {
  const forkOk = (c: GitHubCompare) => [{ fullName: "carol/widget", result: { kind: "ok" as const, compare: c } }];
  const prRaw = { pulls: [pull(12)], pullFiles: [{ number: 12, files: [file("src/a.js")] }] };

  it("says continue for an alive project, citing its pull requests", () => {
    const r = buildCommunityFixes(vitals({ status: "alive" }), raw({ ...prRaw, forks: forkOk(compare()) }), NOW);
    expect(r.recommendation.kind).toBe("continue");
    expect(r.recommendation.basedOn).toEqual(["PR-12"]);
  });

  it("adopts a fork with 3 recent human commits ahead, before reviewing pull requests", () => {
    const r = buildCommunityFixes(vitals(), raw({ ...prRaw, forks: forkOk(compare()) }), NOW);
    expect(r.recommendation.kind).toBe("adopt-fork");
    expect(r.recommendation.basedOn).toEqual(["FORK-carol/widget"]);
    expect(r.recommendation.detail).toContain("carol/widget has 3 human commits ahead");
  });

  it("reviews pull requests when no fork qualifies for adoption", () => {
    const small = compare({ ahead_by: 1, total_commits: 1, commits: [commit("Fix it", daysAgo(30))] });
    const r = buildCommunityFixes(vitals(), raw({ ...prRaw, forks: forkOk(small) }), NOW);
    expect(r.recommendation.kind).toBe("review-pulls");
  });

  it("reuses a contribution when only small or old forks qualify", () => {
    const old = compare({ commits: [commit("a", daysAgo(800)), commit("b", daysAgo(790)), commit("c", daysAgo(780))] });
    const r = buildCommunityFixes(vitals(), raw({ forks: forkOk(old) }), NOW);
    expect(r.recommendation.kind).toBe("reuse-contribution");
  });
});
