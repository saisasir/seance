import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { NOW } from "../../test/fixtures";
import {
  buildCommunityFixes,
  communityReportSchema,
  MAINTAINED_MAX,
  MAINTAINED_MIN_COMMITS,
  MAINTAINED_RECENT_DAYS,
  type CommunityRaw,
  type CommunityVitals,
  type ForkCompareResult,
} from "./communityFixes";
import type { GitHubCompare } from "./schemas";

// Properties P1-P8 from .kiro/specs/community-maintained/design.md.

const DAY_MS = 86_400_000;
const isoDaysAgo = (d: number) => new Date(NOW.getTime() - d * DAY_MS).toISOString();
const name = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);
const filename = fc.constantFrom("src/a.ts", "lib/b.py", "test/c.test.ts", "package.json", "README.md", ".github/ci.yml", "data.bin");
const file = fc.record({ filename, additions: fc.nat(100), deletions: fc.nat(100) });
const commit = fc.record({
  sha: fc.stringMatching(/^[0-9a-f]{7,10}$/),
  author: fc.constantFrom({ login: "carol", type: "User" }, { login: "x[bot]", type: "Bot" }, null),
  commit: fc.record({ message: fc.string({ maxLength: 40 }), author: fc.record({ name: fc.constant("n"), date: fc.integer({ min: 0, max: 900 }).map(isoDaysAgo) }) }),
});
const compare: fc.Arbitrary<GitHubCompare> = fc
  .record({
    commits: fc.array(commit, { maxLength: 8 }),
    files: fc.option(fc.array(file, { maxLength: 5 }), { nil: undefined }),
    extra: fc.nat(5),
    behind: fc.option(fc.nat(500), { nil: undefined }),
  })
  .map(({ commits, files, extra, behind }) => ({
    status: "ahead",
    ahead_by: commits.length + extra,
    total_commits: commits.length + extra,
    commits,
    ...(files && { files }),
    ...(behind !== undefined && { behind_by: behind }),
  }));
const result: fc.Arbitrary<ForkCompareResult> = fc.oneof(
  compare.map((c) => ({ kind: "ok" as const, compare: c })),
  fc.constant({ kind: "unavailable" as const }),
  fc.constant({ kind: "branch-missing" as const }),
);

const scenario = fc
  .uniqueArray(name.map((n) => `${n}/widget`), { minLength: 1, maxLength: 5 })
  .chain((names) =>
    fc.tuple(fc.tuple(...names.map(() => result)), fc.tuple(...names.map(() => fc.integer({ min: 0, max: 600 })))).map(([results, pushes]) => {
      const v: CommunityVitals = {
        owner: "acme",
        repo: "widget",
        status: "dead",
        activeForks: names.map((fullName, i) => ({ fullName, url: `https://github.com/${fullName}`, pushedAt: isoDaysAgo(pushes[i] ?? 0) })),
        metadata: { defaultBranch: "main" },
      };
      const raw: CommunityRaw = { pulls: [], pullFiles: [], forks: names.map((fullName, i) => ({ fullName, result: results[i] ?? { kind: "unavailable" } })) };
      return { v, raw, pushes: new Map(names.map((n, i) => [n, pushes[i] ?? 0])) };
    }),
  );

describe("community-maintained properties", () => {
  it("P1: every listed fork has a source file, enough human commits and a recent push", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw, pushes }) => {
        for (const m of buildCommunityFixes(v, raw, NOW).maintainedForks) {
          expect(m.categories).toContain("source");
          expect(m.humanCommitsAhead).toBeGreaterThanOrEqual(MAINTAINED_MIN_COMMITS);
          expect(pushes.get(m.fullName) ?? Infinity).toBeLessThanOrEqual(MAINTAINED_RECENT_DAYS);
        }
      }),
    );
  });

  it("P2: behind is the compare's number, or null when GitHub left it out", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        for (const m of buildCommunityFixes(v, raw, NOW).maintainedForks) {
          const r = raw.forks.find((f) => f.fullName === m.fullName)?.result;
          expect(r?.kind).toBe("ok");
          if (r?.kind === "ok") expect(m.behindBy).toBe(r.compare.behind_by ?? null);
        }
      }),
    );
  });

  it("P3: every entry matches a fork finding, and never a failed compare", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const report = buildCommunityFixes(v, raw, NOW);
        const ids = new Set(report.findings.filter((f) => f.kind === "fork").map((f) => f.id));
        for (const m of report.maintainedForks) {
          expect(ids.has(m.id)).toBe(true);
          expect(raw.forks.find((f) => f.fullName === m.fullName)?.result.kind).toBe("ok");
        }
      }),
    );
  });

  it("P4: every link is built from the full name", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        for (const m of buildCommunityFixes(v, raw, NOW).maintainedForks) {
          expect(m.url).toBe(`https://github.com/${m.fullName}`);
          expect(m.url).toMatch(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/);
        }
      }),
    );
  });

  it("P5: at most 3 entries, most recent push first", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const list = buildCommunityFixes(v, raw, NOW).maintainedForks;
        expect(list.length).toBeLessThanOrEqual(MAINTAINED_MAX);
        for (let i = 1; i < list.length; i++) {
          expect(Date.parse(list[i - 1]!.pushedAt)).toBeGreaterThanOrEqual(Date.parse(list[i]!.pushedAt));
        }
      }),
    );
  });

  it("P6: findings and the recommendation do not depend on the maintained list", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const withoutBehind: CommunityRaw = {
          ...raw,
          forks: raw.forks.map((f) =>
            f.result.kind === "ok" ? { ...f, result: { kind: "ok" as const, compare: { ...f.result.compare, behind_by: undefined } } } : f,
          ),
        };
        const a = buildCommunityFixes(v, raw, NOW);
        const b = buildCommunityFixes(v, withoutBehind, NOW);
        expect(b.findings).toEqual(a.findings);
        expect(b.recommendation).toEqual(a.recommendation);
        expect(b.maintainedForks.map((m) => m.id)).toEqual(a.maintainedForks.map((m) => m.id));
      }),
    );
  });

  it("P7: the report is valid and deterministic", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        const a = buildCommunityFixes(v, raw, NOW);
        expect(communityReportSchema.safeParse(a).success).toBe(true);
        expect(buildCommunityFixes(v, raw, NOW)).toEqual(a);
      }),
    );
  });

  it("P8: no entry text says successor, official or continuation", () => {
    fc.assert(
      fc.property(scenario, ({ v, raw }) => {
        for (const m of buildCommunityFixes(v, raw, NOW).maintainedForks) expect(m.summary).not.toMatch(/successor|official|continuation/i);
      }),
    );
  });
});
