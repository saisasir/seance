import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { NOW } from "../../test/fixtures";
import {
  alternativesReportSchema,
  buildAlternativesCompare,
  MAX_COMPARED,
  RECENT_PUSH_DAYS,
  type AltRaw,
  type OriginalFacts,
} from "./alternativesCompare";
import type { GitHubAlternativeRepo } from "./schemas";

// Properties P1-P9 from .kiro/specs/alternatives-comparison/design.md.

const DAY_MS = 86_400_000;
const isoDaysAgo = (d: number) => new Date(NOW.getTime() - d * DAY_MS).toISOString();
const date = fc.option(fc.integer({ min: 0, max: 3000 }).map(isoDaysAgo), { nil: null });
const license = fc.oneof(
  fc.constant(null),
  fc.constantFrom({ spdx_id: "MIT", name: "MIT License" }, { spdx_id: "GPL-3.0", name: "GNU GPL v3.0" }, { spdx_id: "NOASSERTION", name: "Other" }, { spdx_id: null, name: "Custom" }),
);
const word = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);

const repo: fc.Arbitrary<GitHubAlternativeRepo> = fc.record({
  full_name: word.map((w) => `${w}/${w}`),
  stargazers_count: fc.nat(100_000),
  forks_count: fc.nat(10_000),
  open_issues_count: fc.nat(10_000),
  archived: fc.boolean(),
  license,
  language: fc.option(fc.constantFrom("TypeScript", "Go", "Rust"), { nil: null }),
  pushed_at: date,
});

const release: fc.Arbitrary<AltRaw["release"]> = fc.oneof(
  fc.record({ published_at: date, tag_name: fc.option(fc.constantFrom("v1.0.0", "2.3.4"), { nil: null }) }).map((value) => ({ kind: "ok" as const, value })),
  fc.constant({ kind: "none" as const }),
  fc.constant({ kind: "unavailable" as const }),
);

const alt = fc
  .record({ slug: word.map((w) => `${w}/${w}`), name: word, repo: fc.option(repo, { nil: null }), release })
  .map((a): AltRaw => a);

const original: fc.Arbitrary<OriginalFacts> = fc.record({
  pushedAt: date,
  stars: fc.nat(100_000),
  archived: fc.boolean(),
  license: fc.oneof(fc.constant(null), fc.constantFrom({ spdxId: "MIT", name: "MIT License" }, { spdxId: "GPL-3.0", name: "GNU GPL v3.0" })),
  lastReleaseDate: date,
});

const input = fc.record({ original, alternatives: fc.array(alt, { maxLength: 6 }) });
const ACTIVITY_SUITS = ["recent-push", "more-active", "recent-release"];

describe("alternatives comparison properties", () => {
  it("P1: every value in a row comes from the input, or is unknown", () => {
    fc.assert(
      fc.property(input, (i) => {
        const report = buildAlternativesCompare(i, NOW);
        report.rows.forEach((row, n) => {
          const raw = i.alternatives[n]!;
          expect(row.slug).toBe(raw.slug);
          expect(row.name).toBe(raw.name);
          if (row.status !== "ok") return;
          const r = raw.repo!;
          expect(row.stars).toBe(r.stargazers_count);
          expect(row.forks).toBe(r.forks_count);
          expect(row.openIssues).toBe(r.open_issues_count);
          expect(row.archived).toBe(r.archived);
          expect(row.language).toBe(r.language ?? null);
          expect(row.lastPush.date).toBe(r.pushed_at);
          expect(row.license.name).toBe(r.license?.name ?? null);
          if (raw.release.kind === "ok") {
            expect(row.release.date).toBe(raw.release.value.published_at ?? null);
            expect(row.release.tag).toBe(raw.release.value.tag_name ?? null);
          } else {
            expect(row.release.date).toBeNull();
            expect(row.release.tag).toBeNull();
          }
        });
      }),
    );
  });

  it("P2: unknown stays unknown", () => {
    fc.assert(
      fc.property(input, (i) => {
        const report = buildAlternativesCompare(i, NOW);
        report.rows.forEach((row, n) => {
          const raw = i.alternatives[n]!;
          if (row.status !== "ok") return;
          if (raw.repo!.pushed_at === null) {
            expect(row.lastPush.ago).toBeNull();
            expect(row.vsOriginal.activity).toBe("unknown");
          }
          if (i.original.pushedAt === null) expect(row.vsOriginal.activity).toBe("unknown");
          if (raw.release.kind === "unavailable") {
            expect(row.release.state).toBe("unknown");
            expect(row.notSuit.map((r) => r.id)).not.toContain("no-release");
          }
          if (row.release.date === null) expect(row.suits.map((r) => r.id)).not.toContain("recent-release");
        });
      }),
    );
  });

  it("P3: every rule has its data present", () => {
    fc.assert(
      fc.property(input, (i) => {
        for (const row of buildAlternativesCompare(i, NOW).rows) {
          if (row.status !== "ok") continue;
          const all = [...row.suits, ...row.notSuit].map((r) => r.id);
          for (const id of all) {
            if (["recent-push", "stale-push"].includes(id)) expect(row.lastPush.date).not.toBeNull();
            if (["more-active", "less-active"].includes(id)) {
              expect(row.lastPush.date).not.toBeNull();
              expect(i.original.pushedAt).not.toBeNull();
            }
            if (id === "recent-release") expect(row.release.date).not.toBeNull();
            if (id === "no-release") expect(row.release.state).toBe("none");
            if (id === "same-licence") expect(row.vsOriginal.license).toBe("same");
            if (id === "licence-differs") expect(row.vsOriginal.license).toBe("different");
            if (id === "no-licence") expect(row.license.state).toBe("none");
            if (id === "archived") expect(row.archived).toBe(true);
            if (id === "more-stars") expect(row.stars).toBeGreaterThan(i.original.stars);
            if (id === "fewer-stars") expect(row.stars).toBeLessThan(i.original.stars);
          }
        }
      }),
    );
  });

  it("P4: an archived alternative never has an activity rule under may suit you", () => {
    fc.assert(
      fc.property(input, (i) => {
        for (const row of buildAlternativesCompare(i, NOW).rows) {
          if (row.status === "ok" && row.archived) {
            for (const r of row.suits) expect(ACTIVITY_SUITS).not.toContain(r.id);
            expect(row.notSuit.map((r) => r.id)).toContain("archived");
          }
        }
      }),
    );
  });

  it("P5: no rule is in both lists or twice in one", () => {
    fc.assert(
      fc.property(input, (i) => {
        for (const row of buildAlternativesCompare(i, NOW).rows) {
          if (row.status !== "ok") continue;
          const all = [...row.suits, ...row.notSuit].map((r) => r.id);
          expect(new Set(all).size).toBe(all.length);
        }
      }),
    );
  });

  it("P6: at most 3 rows, and omitted counts the rest", () => {
    fc.assert(
      fc.property(input, (i) => {
        const report = buildAlternativesCompare(i, NOW);
        expect(report.rows.length).toBeLessThanOrEqual(MAX_COMPARED);
        expect(report.rows.length + report.omitted).toBe(i.alternatives.length);
        expect(alternativesReportSchema.safeParse(report).success).toBe(true);
      }),
    );
  });

  it("P7: the same input and time give the same output", () => {
    fc.assert(
      fc.property(input, (i) => {
        expect(buildAlternativesCompare(i, NOW)).toEqual(buildAlternativesCompare(i, NOW));
      }),
    );
  });

  it("P8: every link is built from the validated slug", () => {
    fc.assert(
      fc.property(input, (i) => {
        for (const row of buildAlternativesCompare(i, NOW).rows) expect(row.url).toBe(`https://github.com/${row.slug}`);
      }),
    );
  });

  it("P9: an unavailable repository gives an unavailable row with a next step and no facts", () => {
    fc.assert(
      fc.property(input, (i) => {
        const report = buildAlternativesCompare(i, NOW);
        report.rows.forEach((row, n) => {
          if (i.alternatives[n]!.repo !== null) return;
          expect(row.status).toBe("unavailable");
          if (row.status === "unavailable") expect(row.nextStep.length).toBeGreaterThan(10);
          expect(Object.keys(row).sort()).toEqual(["name", "nextStep", "slug", "status", "url"]);
        });
        expect(report.complete).toBe(i.alternatives.slice(0, MAX_COMPARED).every((a) => a.repo !== null && a.release.kind !== "unavailable"));
      }),
    );
  });

  it("P10: recent-push fires exactly when the push is within the window and the repository is not archived", () => {
    fc.assert(
      fc.property(input, (i) => {
        for (const row of buildAlternativesCompare(i, NOW).rows) {
          if (row.status !== "ok") continue;
          const days = row.lastPush.date === null ? null : Math.floor((NOW.getTime() - Date.parse(row.lastPush.date)) / DAY_MS);
          const expected = days !== null && days <= RECENT_PUSH_DAYS && !row.archived;
          expect(row.suits.map((r) => r.id).includes("recent-push")).toBe(expected);
        }
      }),
    );
  });
});
