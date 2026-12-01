import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { NOW } from "../../test/fixtures";
import {
  buildCommunityFixes,
  communityReportSchema,
  FILE_CATEGORIES,
  FINDINGS_PER_KIND,
  fileCategory,
  isMeaningful,
  pickCandidatePulls,
  PULL_CANDIDATE_LIMIT,
  RECOMMENDATIONS,
  type CommunityRaw,
  type CommunityVitals,
  type ForkCompareResult,
} from "./communityFixes";
import type { GitHubChangedFile, GitHubCompare, GitHubOpenPull } from "./schemas";
import { STATUSES } from "./status";
import { isBotUser } from "./vitals";

// Properties P1-P8 from .kiro/specs/community-fixes/design.md.

const DAY_MS = 86_400_000;
const isoWithin = (days: number) =>
  fc.integer({ min: 0, max: days }).map((d) => new Date(NOW.getTime() - d * DAY_MS).toISOString());

const name = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);
const path = fc.oneof(
  fc.string({ maxLength: 60 }),
  fc
    .tuple(
      fc.constantFrom("", "src/", "lib/", "docs/", "test/", ".github/workflows/", "assets/"),
      name,
      fc.constantFrom(".ts", ".js", ".py", ".md", ".png", ".yml", ".json", "", ".test.ts", ".txt"),
    )
    .map(([dir, base, ext]) => `${dir}${base}${ext}`),
  fc.constantFrom("package.json", "README.md", "LICENSE", "yarn.lock", ".travis.yml", "requirements.txt"),
);
const changedFile = fc.record({ filename: path.filter((p) => p.length > 0), additions: fc.nat(500), deletions: fc.nat(500) });
const files = fc.array(changedFile, { maxLength: 8 });

const user = fc.oneof(
  fc.constant(null),
  fc.record({ login: name, type: fc.constant("User") }),
  fc.record({ login: name.map((n) => `${n}[bot]`), type: fc.constantFrom("Bot", "User") }),
  fc.record({ login: name, type: fc.constant("Bot") }),
);

const openPull = (n: number): fc.Arbitrary<GitHubOpenPull> =>
  fc.record({
    number: fc.constant(n),
    title: fc.string({ maxLength: 80 }),
    user,
    draft: fc.option(fc.boolean(), { nil: undefined }),
    created_at: isoWithin(2000),
    updated_at: isoWithin(2000),
  });

const pulls = fc
  .uniqueArray(fc.integer({ min: 1, max: 5000 }), { maxLength: 30 })
  .chain((ns) => fc.tuple(...ns.map(openPull)));

const compareCommit = fc.record({
  sha: fc.stringMatching(/^[0-9a-f]{7,12}$/),
  author: user,
  commit: fc.record({
    message: fc.string({ maxLength: 200 }),
    author: fc.record({ name: fc.option(name, { nil: undefined }), date: fc.option(isoWithin(2000), { nil: undefined }) }),
  }),
});

const compare: fc.Arbitrary<GitHubCompare> = fc
  .record({ commits: fc.array(compareCommit, { maxLength: 20 }), files: fc.option(files, { nil: undefined }), extra: fc.nat(30) })
  .map(({ commits, files, extra }) => ({
    status: "ahead",
    ahead_by: commits.length + extra,
    total_commits: commits.length + extra,
    commits,
    ...(files && { files }),
  }));

const forkResult: fc.Arbitrary<ForkCompareResult> = fc.oneof(
  compare.map((c) => ({ kind: "ok" as const, compare: c })),
  fc.constant({ kind: "unavailable" as const }),
  fc.constant({ kind: "branch-missing" as const }),
);

const forkNames = fc.uniqueArray(name.map((n) => `${n}/widget`), { maxLength: 5 });

const scenario = fc
  .record({
    status: fc.constantFrom(...STATUSES),
    pulls: fc.option(pulls, { nil: null }),
    forkNames,
    fileLists: fc.array(fc.option(files, { nil: null }), { minLength: 30, maxLength: 30 }),
  })
  .chain(({ status, pulls, forkNames, fileLists }) =>
    fc.tuple(...forkNames.map(() => forkResult)).map((results) => {
      const v: CommunityVitals = {
        owner: "acme",
        repo: "widget",
        status,
        activeForks: forkNames.map((fullName) => ({ fullName, url: `https://github.com/${fullName}`, pushedAt: NOW.toISOString() })),
        metadata: { defaultBranch: "main" },
      };
      const raw: CommunityRaw = {
        pulls,
        pullFiles: (pulls ?? []).map((p, i) => ({ number: p.number, files: fileLists[i] ?? null })),
        forks: forkNames.map((fullName, i) => ({ fullName, result: results[i] ?? { kind: "unavailable" } })),
      };
      return { v, raw };
    }),
  );

const NOT_MEANINGFUL = new Set(["docs", "ci", "other"]);

describe("community fixes properties", () => {
  it("P1: fileCategory gives one of six categories for any string", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (p) => {
        expect(FILE_CATEGORIES).toContain(fileCategory(p));
      }),
    );
  });

  it("P2: files that are all docs, CI or other are never meaningful", () => {
    fc.assert(
      fc.property(files, (fs) => {
        const filtered = fs.filter((f) => NOT_MEANINGFUL.has(fileCategory(f.filename)));
        expect(isMeaningful(filtered)).toBe(false);
      }),
    );
  });

  it("P3, P4: no finding is a bot or draft pull request, and bot commits never count as human", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        const byNumber = new Map((raw.pulls ?? []).map((p) => [p.number, p]));
        for (const f of report.findings) {
          if (f.kind === "pull") {
            const source = byNumber.get(f.number ?? -1);
            expect(source).toBeDefined();
            expect(isBotUser(source?.user)).toBe(false);
            expect(source?.draft).not.toBe(true);
          } else {
            const fork = raw.forks.find((x) => `FORK-${x.fullName}` === f.id);
            const c = fork?.result.kind === "ok" ? fork.result.compare : null;
            expect(c).not.toBeNull();
            const humans = (c?.commits ?? []).filter((x) => !isBotUser(x.author) && !/\[bot\]$/i.test((x.author?.login ?? x.commit.author?.name ?? "").trim()));
            expect(f.humanCommitsAhead).toBe(humans.length);
            expect(f.humanCommitsAhead).toBeGreaterThan(0);
          }
        }
      }),
    );
  });

  it("P5: at most 5 candidates, and at most 5 findings of each kind", () => {
    fc.assert(
      fc.property(pulls, scenario, (ps, { v, raw }) => {
        expect(pickCandidatePulls(ps).length).toBeLessThanOrEqual(PULL_CANDIDATE_LIMIT);
        const report = buildCommunityFixes(v, raw, NOW);
        expect(report.findings.filter((f) => f.kind === "pull").length).toBeLessThanOrEqual(FINDINGS_PER_KIND);
        expect(report.findings.filter((f) => f.kind === "fork").length).toBeLessThanOrEqual(FINDINGS_PER_KIND);
      }),
    );
  });

  it("P6: every link is built by code from the validated name and number, and the report validates", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        expect(communityReportSchema.safeParse(report).success).toBe(true);
        for (const f of report.findings) {
          expect(f.url).toBe(f.kind === "pull" ? `https://github.com/acme/widget/pull/${f.number}` : `https://github.com/${f.repoFullName}`);
        }
      }),
    );
  });

  it("P7: the recommendation follows the rules, and cites only findings in the report", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        const { kind, basedOn } = report.recommendation;
        expect(RECOMMENDATIONS).toContain(kind);
        const ids = new Set(report.findings.map((f) => f.id));
        for (const id of basedOn) expect(ids.has(id)).toBe(true);

        const pullsFound = report.findings.filter((f) => f.kind === "pull");
        const forksFound = report.findings.filter((f) => f.kind === "fork");
        const adoptable = forksFound.some(
          (f) => (f.humanCommitsAhead ?? 0) >= 3 && f.date !== null && NOW.getTime() - Date.parse(f.date) <= 365 * DAY_MS,
        );
        // Nothing found with part of the sample unanswered is "unknown", never "none" (honesty rule).
        const expected =
          v.status === "alive"
            ? "continue"
            : adoptable
              ? "adopt-fork"
              : pullsFound.length > 0
                ? "review-pulls"
                : forksFound.length > 0
                  ? "reuse-contribution"
                  : report.complete
                    ? "none"
                    : "unknown";
        expect(report.complete).toBe(raw.pulls !== null && !report.notChecked.some((n) => n.reason === "unavailable"));
        expect(kind).toBe(expected);
      }),
    );
  });

  it("P8: an item GitHub did not answer is listed as not checked and never as a finding", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        const found = new Set(report.findings.map((f) => f.id));
        const candidates = new Set(pickCandidatePulls(raw.pulls ?? []).map((p) => p.number));
        for (const p of raw.pullFiles) {
          if (p.files === null && candidates.has(p.number)) {
            expect(found.has(`PR-${p.number}`)).toBe(false);
            expect(report.notChecked).toContainEqual({ id: `PR-${p.number}`, reason: "unavailable" });
          }
        }
        for (const f of raw.forks) {
          if (f.result.kind !== "ok") {
            expect(found.has(`FORK-${f.fullName}`)).toBe(false);
            expect(report.notChecked).toContainEqual({ id: `FORK-${f.fullName}`, reason: f.result.kind });
          }
        }
      }),
    );
  });

  it("P5 at the cap: many meaningful forks and pull requests still give at most 5 of each", () => {
    const meaningful = { status: "ahead", ahead_by: 1, total_commits: 1, files: [{ filename: "src/a.ts", additions: 1, deletions: 0 }] };
    fc.assert(
      fc.property(fc.integer({ min: 6, max: 10 }), fc.integer({ min: 6, max: 30 }), (forkCount, pullCount) => {
        const names = Array.from({ length: forkCount }, (_, i) => `f${i}/widget`);
        const ps = Array.from({ length: pullCount }, (_, i) => ({
          number: i + 1,
          title: "Fix",
          user: { login: `u${i}`, type: "User" },
          draft: false,
          created_at: NOW.toISOString(),
          updated_at: new Date(NOW.getTime() - i * DAY_MS).toISOString(),
        }));
        const report = buildCommunityFixes(
          { owner: "acme", repo: "widget", status: "dead", activeForks: [], metadata: { defaultBranch: "main" } },
          {
            pulls: ps,
            pullFiles: ps.map((p) => ({ number: p.number, files: [{ filename: "src/a.ts", additions: 1, deletions: 0 }] })),
            forks: names.map((fullName, i) => ({
              fullName,
              result: {
                kind: "ok" as const,
                compare: { ...meaningful, commits: [{ sha: `abc123${i}`, author: { login: "x", type: "User" }, commit: { message: "m", author: { date: NOW.toISOString() } } }] },
              },
            })),
          },
          NOW,
        );
        expect(report.findings.filter((f) => f.kind === "pull")).toHaveLength(FINDINGS_PER_KIND);
        expect(report.findings.filter((f) => f.kind === "fork")).toHaveLength(FINDINGS_PER_KIND);
        expect(communityReportSchema.safeParse(report).success).toBe(true);
      }),
      { numRuns: 20 },
    );
  });

  it("findings only ever contain changes that are meaningful", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        for (const f of report.findings) {
          expect(f.categories.some((c) => c === "source" || c === "tests" || c === "dependencies")).toBe(true);
        }
      }),
    );
  });
});

// Keeps the GitHubChangedFile import used when the types above change.
export type _Unused = GitHubChangedFile;
