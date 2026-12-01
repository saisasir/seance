import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { NOT_FOUND, NOW, ok, UNAVAILABLE } from "../../test/ecosystemFixtures";
import {
  buildEcosystemRecord,
  ecosystemReportSchema,
  MAX_ADVISORIES_PER_PACKAGE,
  MAX_ADVISORIES_TOTAL,
  MAX_PACKAGES,
  REGISTRY_SYSTEMS,
  type EcosystemRaw,
  type Fetched,
  type RawPackage,
} from "./ecosystem";
import type { DepsDevAdvisory, DepsDevPackage, DepsDevProject, DepsDevVersion } from "./schemas";

// Properties P1-P8 from .kiro/specs/ecosystem-record/design.md.

const repo = { owner: "acme", repo: "widget" };
const build = (raw: EcosystemRaw) => buildEcosystemRecord(repo, raw, NOW);

/** ok most of the time, with a real share of 404s and failures, so every rule meets every kind of answer. */
const fetched = <T>(value: fc.Arbitrary<T>): fc.Arbitrary<Fetched<T>> =>
  fc.oneof(
    { weight: 6, arbitrary: value.map((v): Fetched<T> => ok(v)) },
    { weight: 1, arbitrary: fc.constant<Fetched<T>>(NOT_FOUND) },
    { weight: 2, arbitrary: fc.constant<Fetched<T>>(UNAVAILABLE) },
  );

const dateText = fc.oneof(
  // Whole timestamps, so a date is never invalid (fc.date can produce an invalid one).
  { weight: 5, arbitrary: fc.integer({ min: Date.parse("2012-01-01"), max: Date.parse("2026-06-15") }).map((ms) => new Date(ms).toISOString()) },
  { weight: 1, arbitrary: fc.constantFrom("not a date", "", "2026-13-45") },
  { weight: 1, arbitrary: fc.constant(undefined) },
);
const reason = fc.option(fc.string({ maxLength: 400 }), { nil: undefined });

const advisoryId = fc.constantFrom("GHSA-aaaa-bbbb-cccc", "CVE-2024-0001", "OSV-2024-1", "GHSA-1111-2222-3333", "GHSA-xxxx-yyyy-zzzz", "GHSA-qqqq-rrrr-ssss", "GHSA-tttt-uuuu-vvvv", "GHSA-wwww-xxxx-0000");
const maybeBadId = fc.oneof({ weight: 8, arbitrary: advisoryId }, { weight: 1, arbitrary: fc.constantFrom("bad id!", "a/b", "") });

const depsPackage: fc.Arbitrary<DepsDevPackage> = fc.record({
  versions: fc.option(
    fc.array(
      fc.record({
        versionKey: fc.record({ version: fc.constantFrom("1.0.0", "2.3.4") }),
        publishedAt: dateText,
        isDefault: fc.option(fc.boolean(), { nil: undefined }),
        isDeprecated: fc.option(fc.boolean(), { nil: undefined }),
        deprecatedReason: reason,
      }),
      { maxLength: 4 },
    ),
    { nil: undefined },
  ),
});

const depsVersion: fc.Arbitrary<DepsDevVersion> = fc.record({
  publishedAt: dateText,
  isDeprecated: fc.option(fc.boolean(), { nil: undefined }),
  deprecatedReason: reason,
  licenses: fc.option(fc.array(fc.constantFrom("MIT", "Apache-2.0", "non-standard", "GPL-3.0-only", "x".repeat(150)), { maxLength: 12 }), { nil: undefined }),
  advisoryKeys: fc.option(fc.array(fc.record({ id: maybeBadId }), { maxLength: 12 }), { nil: undefined }),
});

const depsAdvisory: fc.Arbitrary<DepsDevAdvisory> = fc.record({
  title: fc.option(fc.string({ maxLength: 400 }), { nil: undefined }),
  aliases: fc.option(fc.array(fc.string({ maxLength: 120 }), { maxLength: 8 }), { nil: undefined }),
  cvss3Score: fc.option(fc.oneof(fc.double({ min: -2, max: 12, noNaN: true })), { nil: undefined }),
});

const rawPackage: fc.Arbitrary<RawPackage> = fc.record({
  ref: fc.record({ system: fc.constantFrom(...REGISTRY_SYSTEMS), name: fc.constantFrom("widget", "@scope/pkg", "a.b_c", "github.com/acme/widget") }),
  package: fetched(depsPackage),
  latestVersion: fc.constantFrom("1.0.0", "2.3.4", null, "bad version/../"),
  version: fetched(depsVersion),
  advisories: fc.array(fc.record({ id: maybeBadId, detail: fetched(depsAdvisory) }), { maxLength: 8 }),
  downloads: fc.oneof(fc.constant(null), fetched(fc.nat(5_000_000))),
});

const depsProject: fc.Arbitrary<DepsDevProject> = fc.record({
  scorecard: fc.option(
    fc.record({
      date: dateText,
      overallScore: fc.option(fc.double({ min: -1, max: 11, noNaN: true }), { nil: undefined }),
      checks: fc.option(fc.array(fc.record({ name: fc.constantFrom("Maintained", "Code-Review", "Fuzzing", "x".repeat(100)), score: fc.integer({ min: -1, max: 11 }) }), { maxLength: 35 }), { nil: undefined }),
    }),
    { nil: null },
  ),
});

const rawRecord: fc.Arbitrary<EcosystemRaw> = fc.record({
  project: fetched(depsProject),
  mapped: fetched(fc.record({ total: fc.nat(40) })),
  packages: fc.array(rawPackage, { maxLength: 5 }),
});

describe("ecosystem record properties", () => {
  it("P1: an advisory count is null unless the version request answered, and then 'none-found' is not possible", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        const r = build(raw);
        r.packages.forEach((p, i) => {
          const source = raw.packages[i]!;
          if (source.version.status !== "ok") {
            expect(p.advisoryCount).toBeNull();
            expect(p.licenses).toBeNull();
            expect(p.level).not.toBe("none-found");
          } else {
            expect(p.advisoryCount).not.toBeNull();
          }
        });
      }),
    );
  });

  it("P2: a package whose latest version is deprecated always has level 'concerns'", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        for (const p of build(raw).packages) {
          if (p.deprecated === true) {
            expect(p.level).toBe("concerns");
            expect(p.signals.some((s) => s.id === "deprecated" && s.kind === "concern")).toBe(true);
          }
        }
      }),
    );
  });

  it("P3: adding an advisory never improves a package, and never removes a signal", () => {
    fc.assert(
      fc.property(rawPackage, (pkg) => {
        if (pkg.version.status !== "ok") return;
        const base = build({ project: ok({}), mapped: ok({ total: 1 }), packages: [pkg] }).packages[0]!;
        const keys = [...(pkg.version.value.advisoryKeys ?? []), { id: "GHSA-new0-new0-new0" }];
        const more = build({ project: ok({}), mapped: ok({ total: 1 }), packages: [{ ...pkg, version: ok({ ...pkg.version.value, advisoryKeys: keys }) }] }).packages[0]!;
        if (base.level === "concerns") expect(more.level).toBe("concerns");
        for (const s of base.signals) expect(more.signals.map((x) => x.id)).toContain(s.id);
        expect(more.advisoryCount).toBe((base.advisoryCount ?? 0) + 1);
        expect(more.signals.some((s) => s.id === "advisories")).toBe(true);
        expect(more.level).toBe("concerns");
      }),
    );
  });

  it("P4: with neither the listing nor the version answered, the level is 'unknown' and no fact is invented", () => {
    fc.assert(
      fc.property(rawPackage, fc.constantFrom(NOT_FOUND, UNAVAILABLE), fc.constantFrom(NOT_FOUND, UNAVAILABLE), (pkg, a, b) => {
        const p = build({ project: ok({}), mapped: ok({ total: 1 }), packages: [{ ...pkg, package: a, version: b }] }).packages[0]!;
        expect(p.level).toBe("unknown");
        expect(p.signals.filter((s) => s.kind === "concern")).toEqual([]);
        expect([p.deprecated, p.ageDays, p.versionCount, p.advisoryCount, p.licenses]).toEqual([null, null, null, null, null]);
      }),
    );
  });

  it("P5: every record is valid, every link is built from a safe name, and the text is short", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        const r = build(raw);
        expect(ecosystemReportSchema.safeParse(r).success).toBe(true);
        for (const p of r.packages) {
          if (p.registryUrl) expect(p.registryUrl).toMatch(/^https:\/\/[a-z.]+\/[\w.@/~:+-]+$/);
          for (const a of p.advisories) expect(a.url).toBe(`https://osv.dev/vulnerability/${a.id}`);
          for (const t of [p.deprecatedReason, ...p.advisories.map((a) => a.title)]) {
            if (t !== null) expect(t.length).toBeLessThanOrEqual(200);
            if (t !== null) expect(t).not.toMatch(/[\r\n]/);
          }
        }
      }),
    );
  });

  it("P6: at most 3 packages, 5 advisories each, and 8 in all", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        const r = build(raw);
        expect(r.packages.length).toBeLessThanOrEqual(MAX_PACKAGES);
        for (const p of r.packages) expect(p.advisories.length).toBeLessThanOrEqual(MAX_ADVISORIES_PER_PACKAGE);
        expect(r.packages.reduce((n, p) => n + p.advisories.length, 0)).toBeLessThanOrEqual(MAX_ADVISORIES_TOTAL);
        expect(r.scorecard?.checks.length ?? 0).toBeLessThanOrEqual(30);
      }),
    );
  });

  it("P7: the same input always gives the same record", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        expect(build(raw)).toEqual(build(structuredClone(raw)));
      }),
    );
  });

  it("P8: the record is complete if and only if no listed part is unavailable", () => {
    fc.assert(
      fc.property(rawRecord, (raw) => {
        const listed = raw.packages.slice(0, MAX_PACKAGES);
        const parts: Fetched<unknown>[] = [
          raw.project,
          raw.mapped,
          ...listed.flatMap((p) => [p.package, p.version, ...(p.downloads ? [p.downloads] : []), ...p.advisories.map((a) => a.detail)]),
        ];
        expect(build(raw).complete).toBe(parts.every((f) => f.status !== "unavailable"));
      }),
    );
  });

  it("coverage guard: the generator reaches every level, and both complete and incomplete records", () => {
    const records = fc.sample(rawRecord, { numRuns: 400, seed: 11 }).map(build);
    const levels = new Set(records.flatMap((r) => r.packages.map((p) => p.level)));
    expect([...levels].sort()).toEqual(["concerns", "none-found", "unknown"]);
    expect(records.some((r) => r.complete)).toBe(true);
    expect(records.some((r) => !r.complete)).toBe(true);
    expect(records.some((r) => r.packages.some((p) => p.signals.some((s) => s.id === "wide-use")))).toBe(true);
    expect(records.some((r) => r.scorecardSignals.length > 0)).toBe(true);
  });
});
