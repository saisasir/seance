import { describe, expect, it } from "vitest";
import { NOT_FOUND, NOW, ok, publishedDaysAgo, rawPackage, rawRecord, UNAVAILABLE } from "../../test/ecosystemFixtures";
import {
  buildEcosystemRecord,
  ecosystemReportSchema,
  MAX_ADVISORIES_TOTAL,
  osvUrl,
  registryUrl,
  validAdvisoryId,
  validPackageName,
  validVersion,
  type RawPackage,
} from "./ecosystem";

const repo = { owner: "acme", repo: "widget" };
const build = (raw = rawRecord()) => buildEcosystemRecord(repo, raw, NOW);
const only = (p: Partial<RawPackage>) => build(rawRecord({ packages: [rawPackage(p)] })).packages[0]!;
const ids = (p: { signals: { id: string }[] }) => p.signals.map((s) => s.id);

const withAge = (days: number, extra: Partial<RawPackage> = {}) =>
  only({ version: ok({ publishedAt: publishedDaysAgo(days), licenses: ["MIT"] }), ...extra });

// Review finding: an advisory ID that cannot be used for a link still counts as an advisory.
describe("advisories with an unusable ID", () => {
  it("counts them, shows only the usable ones, and never builds a link from them", () => {
    const r = buildEcosystemRecord(
      { owner: "acme", repo: "widget" },
      rawRecord({
        packages: [
          rawPackage({
            version: ok({ licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }, { id: ".." }, { id: "has space" }] }),
            advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: ok({ title: "x" }) }],
          }),
        ],
      }),
      NOW,
    );
    expect(r.packages[0]?.advisoryCount).toBe(3);
    expect(r.packages[0]?.advisories.map((a) => a.id)).toEqual(["GHSA-aaaa-bbbb-cccc"]);
    expect(r.packages[0]?.level).toBe("concerns");
    expect(validAdvisoryId("..")).toBe(false);
    expect(validAdvisoryId(".")).toBe(false);
    expect(validVersion("..")).toBe(false);
    expect(osvUrl("..")).toBeNull();
  });
});

describe("a package with nothing wrong", () => {
  it("is 'none-found', with exact facts and no signals", () => {
    const r = build();
    expect(ecosystemReportSchema.safeParse(r).success).toBe(true);
    const p = r.packages[0]!;
    expect(p).toMatchObject({
      system: "NPM",
      name: "widget",
      registryUrl: "https://www.npmjs.com/package/widget",
      latestVersion: "1.2.0",
      ageDays: 45,
      versionCount: 2,
      deprecated: false,
      deprecatedReason: null,
      licenses: ["MIT"],
      advisoryCount: 0,
      weeklyDownloads: 5000,
      level: "none-found",
      signals: [],
      sources: { package: "answered", version: "answered", downloads: "answered" },
    });
    expect(r.complete).toBe(true);
    expect(r.packagesMapped).toBe(1);
  });

  it("reads the Scorecard, and shows a check that did not run as unknown, not as zero", () => {
    const { scorecard, scorecardSignals } = build();
    expect(scorecard).toEqual({
      overall: 7.2,
      date: "2026-06-01T00:00:00.000Z",
      checks: [
        { name: "Maintained", score: 10 },
        { name: "Code-Review", score: null },
      ],
    });
    expect(scorecardSignals).toEqual([]);
  });
});

describe("deprecation", () => {
  it("is a concern, and always makes the level 'concerns'", () => {
    const p = only({ version: ok({ publishedAt: publishedDaysAgo(10), isDeprecated: true, deprecatedReason: "Use gadget\ninstead.  <b>now</b>", licenses: ["MIT"] }) });
    expect(p.deprecated).toBe(true);
    expect(p.deprecatedReason).toBe("Use gadget instead. <b>now</b>");
    expect(p.level).toBe("concerns");
    expect(p.signals[0]).toMatchObject({ id: "deprecated", kind: "concern" });
  });

  it("cuts a long reason to 200 characters", () => {
    const p = only({ version: ok({ isDeprecated: true, deprecatedReason: "x".repeat(500), licenses: ["MIT"] }) });
    expect(p.deprecatedReason).toHaveLength(200);
  });

  it("falls back to the package listing when the version request failed", () => {
    const p = only({
      version: UNAVAILABLE,
      package: ok({ versions: [{ versionKey: { version: "1.2.0" }, isDefault: true, isDeprecated: true, publishedAt: publishedDaysAgo(5) }] }),
    });
    expect(p.deprecated).toBe(true);
    expect(p.level).toBe("concerns");
  });

  it("is unknown, not false, when neither source answered", () => {
    const p = only({ version: UNAVAILABLE, package: UNAVAILABLE });
    expect(p.deprecated).toBeNull();
  });
});

describe("advisories", () => {
  const detail = (score?: number) => ok({ title: "Prototype pollution\nin widget", aliases: ["CVE-2024-0001"], ...(score !== undefined && { cvss3Score: score }) });

  it("counts them, lists the ones whose details were fetched, and names the highest severity among them", () => {
    const p = only({
      version: ok({ publishedAt: publishedDaysAgo(10), licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }, { id: "GHSA-dddd-eeee-ffff" }, { id: "GHSA-gggg-hhhh-iiii" }] }),
      advisories: [
        { id: "GHSA-aaaa-bbbb-cccc", detail: detail(9.8) },
        { id: "GHSA-dddd-eeee-ffff", detail: detail(5.0) },
      ],
    });
    expect(p.advisoryCount).toBe(3);
    expect(p.advisories.map((a) => a.id)).toEqual(["GHSA-aaaa-bbbb-cccc", "GHSA-dddd-eeee-ffff"]);
    expect(p.advisories[0]).toEqual({
      id: "GHSA-aaaa-bbbb-cccc",
      url: "https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc",
      title: "Prototype pollution in widget",
      aliases: ["CVE-2024-0001"],
      severity: 9.8,
    });
    expect(p.level).toBe("concerns");
    expect(p.signals[0]?.text).toBe("The latest version has 3 known security advisories. The highest severity among those with details is 9.8 of 10.");
  });

  it("says one advisory in the singular, and omits the severity when no detail was fetched", () => {
    const p = only({ version: ok({ licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }), advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: UNAVAILABLE }] });
    expect(p.signals[0]?.text).toBe("The latest version has 1 known security advisory.");
    expect(p.advisories[0]).toMatchObject({ title: null, aliases: [], severity: null });
  });

  // Was 1 (an unsafe ID was dropped before counting). Now 2: it still counts as an advisory, but is never shown or linked.
  it("counts an advisory once however many times it is listed, counts an ID that is not safe, and ignores an empty one", () => {
    const p = only({ version: ok({ licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }, { id: "GHSA-aaaa-bbbb-cccc" }, { id: "bad id!" }, { id: "" }] }) });
    expect(p.advisoryCount).toBe(2);
  });

  it("is 0 when the version request answered with none, and null when it did not answer", () => {
    expect(only({ version: ok({ licenses: ["MIT"] }) }).advisoryCount).toBe(0);
    expect(only({ version: UNAVAILABLE }).advisoryCount).toBeNull();
    expect(only({ version: NOT_FOUND }).advisoryCount).toBeNull();
  });

  it("ignores a severity outside 0 to 10", () => {
    const p = only({ version: ok({ licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }), advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: detail(42) }] });
    expect(p.advisories[0]?.severity).toBeNull();
  });

  it("lists at most 5 per package and 8 in all", () => {
    const five = (prefix: string) => Array.from({ length: 7 }, (_, i) => ({ id: `${prefix}-${i}`, detail: detail(1) }));
    const pkg = (name: string, prefix: string) =>
      rawPackage({
        ref: { system: "NPM", name },
        version: ok({ licenses: ["MIT"], advisoryKeys: five(prefix).map((a) => ({ id: a.id })) }),
        advisories: five(prefix),
      });
    const r = build(rawRecord({ mapped: ok({ total: 3 }), packages: [pkg("a", "A"), pkg("b", "B"), pkg("c", "C")] }));
    expect(r.packages.map((p) => p.advisories.length)).toEqual([5, 3, 0]);
    expect(r.packages.flatMap((p) => p.advisories).length).toBe(MAX_ADVISORIES_TOTAL);
    expect(r.packages.map((p) => p.advisoryCount)).toEqual([7, 7, 7]);
  });
});

describe("age of the latest release", () => {
  it("is a concern at 730 days, a note at 365, and nothing below", () => {
    expect(withAge(729).signals.filter((s) => s.id === "stale")).toMatchObject([{ kind: "note" }]);
    expect(withAge(730).signals.filter((s) => s.id === "stale")).toMatchObject([{ kind: "concern" }]);
    expect(withAge(365).signals.filter((s) => s.id === "stale")).toMatchObject([{ kind: "note" }]);
    expect(ids(withAge(364))).not.toContain("stale");
  });

  it("makes a note alone leave the level at 'none-found', and a concern make it 'concerns'", () => {
    expect(withAge(400).level).toBe("none-found");
    expect(withAge(800).level).toBe("concerns");
  });

  it("is unknown, with no signal, when there is no publish date", () => {
    const p = only({ version: ok({ licenses: ["MIT"] }), package: ok({ versions: [{ versionKey: { version: "1.2.0" }, isDefault: true }] }) });
    expect(p.ageDays).toBeNull();
    expect(ids(p)).not.toContain("stale");
  });

  it("ignores a publish date that is not a date", () => {
    expect(only({ version: ok({ publishedAt: "yesterday-ish", licenses: ["MIT"] }), package: ok({ versions: [] }) }).publishedAt).toBeNull();
  });
});

describe("licenses", () => {
  it("is a note when deps.dev lists none, and an empty list, which is a fact about deps.dev", () => {
    const p = only({ version: ok({ publishedAt: publishedDaysAgo(5) }) });
    expect(p.licenses).toEqual([]);
    expect(p.signals).toMatchObject([{ id: "license", kind: "note", text: "deps.dev lists no license for the latest version." }]);
    expect(p.level).toBe("none-found");
  });

  it("is a note when the license is non-standard", () => {
    expect(only({ version: ok({ publishedAt: publishedDaysAgo(5), licenses: ["non-standard"] }) }).signals).toMatchObject([{ id: "license", kind: "note" }]);
  });

  it("is unknown, not 'none', when the version request failed", () => {
    const p = only({ version: UNAVAILABLE });
    expect(p.licenses).toBeNull();
    expect(ids(p)).not.toContain("license");
  });
});

describe("wide use", () => {
  const deprecated = (downloads: number) => only({ version: ok({ isDeprecated: true, licenses: ["MIT"], publishedAt: publishedDaysAgo(5) }), downloads: ok(downloads) });

  it("is a concern at 100,000 downloads a week when the package has a problem", () => {
    expect(ids(deprecated(100_000))).toContain("wide-use");
    expect(ids(deprecated(99_999))).not.toContain("wide-use");
  });

  it("does not fire for a widely used package with no problem", () => {
    expect(ids(only({ downloads: ok(5_000_000) }))).not.toContain("wide-use");
  });

  it("fires for a widely used package with no release for 730 days", () => {
    expect(ids(withAge(800, { downloads: ok(300_000) }))).toContain("wide-use");
  });

  it("is unknown, with no signal, when downloads are not known", () => {
    const p = only({ version: ok({ isDeprecated: true, licenses: ["MIT"] }), downloads: UNAVAILABLE });
    expect(p.weeklyDownloads).toBeNull();
    expect(ids(p)).not.toContain("wide-use");
  });

  it("says downloads are not applicable for a system that has no source", () => {
    const p = only({ ref: { system: "PYPI", name: "widget" }, downloads: null });
    expect(p.sources.downloads).toBe("not-applicable");
    expect(p.weeklyDownloads).toBeNull();
  });
});

describe("what is unknown stays unknown", () => {
  it("makes a package whose sources both failed 'unknown', with every fact null", () => {
    const p = only({ package: UNAVAILABLE, version: UNAVAILABLE, downloads: UNAVAILABLE });
    expect(p).toMatchObject({ level: "unknown", advisoryCount: null, licenses: null, deprecated: null, ageDays: null, versionCount: null, weeklyDownloads: null, signals: [] });
  });

  it("does not call a package 'none-found' when only the package listing answered", () => {
    expect(only({ version: UNAVAILABLE }).level).toBe("unknown");
    expect(only({ version: NOT_FOUND }).level).toBe("unknown");
  });

  it("does not call a package 'none-found' when only the version request answered", () => {
    expect(only({ package: UNAVAILABLE }).level).toBe("unknown");
  });

  it("is unknown when deps.dev marks no latest version", () => {
    const p = only({ latestVersion: null, version: NOT_FOUND });
    expect(p.latestVersion).toBeNull();
    expect(p.level).toBe("unknown");
  });

  it("drops a latest version that is not a safe string", () => {
    expect(only({ latestVersion: "1.0.0/../../x" }).latestVersion).toBeNull();
  });
});

describe("the Scorecard", () => {
  const project = (checks: { name: string; score: number }[], overallScore?: number) =>
    rawRecord({ project: ok({ scorecard: { checks, ...(overallScore !== undefined && { overallScore }) } }) });

  it("is a concern when Maintained scores 0, and not when the check did not run", () => {
    expect(build(project([{ name: "Maintained", score: 0 }])).scorecardSignals).toMatchObject([{ id: "scorecard-maintained", kind: "concern" }]);
    expect(build(project([{ name: "Maintained", score: -1 }])).scorecardSignals).toEqual([]);
    expect(build(project([{ name: "Maintained", score: 1 }])).scorecardSignals).toEqual([]);
  });

  it("is a note when the overall score is below 4", () => {
    expect(build(project([], 3.9)).scorecardSignals).toMatchObject([{ id: "scorecard-low", kind: "note", text: "The OpenSSF Scorecard overall score is 3.9 of 10." }]);
    expect(build(project([], 4)).scorecardSignals).toEqual([]);
  });

  it("is absent, not zero, when deps.dev has no Scorecard for the project", () => {
    const r = build(rawRecord({ project: ok({}) }));
    expect(r.scorecard).toBeNull();
    expect(r.sources.scorecard).toBe("answered");
  });

  it("says deps.dev does not know the project, or did not answer", () => {
    expect(build(rawRecord({ project: NOT_FOUND })).sources.scorecard).toBe("not-found");
    const failed = build(rawRecord({ project: UNAVAILABLE }));
    expect(failed.sources.scorecard).toBe("unavailable");
    expect(failed.complete).toBe(false);
  });

  it("ignores a score outside 0 to 10", () => {
    expect(build(project([], 99)).scorecard?.overall).toBeNull();
  });
});

describe("which packages", () => {
  it("lists 3 at most and says how many deps.dev maps", () => {
    const many = Array.from({ length: 5 }, (_, i) => rawPackage({ ref: { system: "NPM", name: `pkg-${i}` } }));
    const r = build(rawRecord({ mapped: ok({ total: 5 }), packages: many }));
    expect(r.packages.map((p) => p.name)).toEqual(["pkg-0", "pkg-1", "pkg-2"]);
    expect(r.packagesMapped).toBe(5);
  });

  it("says deps.dev maps none, as a fact, and unknown when it did not answer", () => {
    const none = build(rawRecord({ mapped: NOT_FOUND, packages: [] }));
    expect(none).toMatchObject({ packagesMapped: 0, sources: { packages: "not-found" }, complete: true });
    const unknown = build(rawRecord({ mapped: UNAVAILABLE, packages: [] }));
    expect(unknown).toMatchObject({ packagesMapped: null, sources: { packages: "unavailable" }, complete: false });
  });

  it("is incomplete when any part of a listed package did not answer, and complete when a 404 is the answer", () => {
    expect(build(rawRecord({ packages: [rawPackage({ downloads: UNAVAILABLE })] })).complete).toBe(false);
    expect(build(rawRecord({ packages: [rawPackage({ downloads: NOT_FOUND })] })).complete).toBe(true);
    expect(build(rawRecord({ packages: [rawPackage({ advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: UNAVAILABLE }] })] })).complete).toBe(false);
  });

  it("does not count a package that is not listed", () => {
    const hidden = Array.from({ length: 4 }, () => rawPackage());
    hidden[3] = rawPackage({ package: UNAVAILABLE });
    expect(build(rawRecord({ mapped: ok({ total: 4 }), packages: hidden })).complete).toBe(true);
  });
});

describe("links", () => {
  it.each([
    ["NPM", "widget", "https://www.npmjs.com/package/widget"],
    ["NPM", "@scope/pkg", "https://www.npmjs.com/package/@scope/pkg"],
    ["PYPI", "widget", "https://pypi.org/project/widget/"],
    ["CARGO", "widget", "https://crates.io/crates/widget"],
    ["NUGET", "Widget.Core", "https://www.nuget.org/packages/Widget.Core"],
    ["RUBYGEMS", "widget", "https://rubygems.org/gems/widget"],
    ["GO", "github.com/acme/widget", "https://pkg.go.dev/github.com/acme/widget"],
    ["MAVEN", "org.acme:widget", null],
  ] as const)("%s %s", (system, name, expected) => {
    expect(registryUrl(system, name)).toBe(expected);
  });

  it("builds no link from an unsafe name", () => {
    for (const bad of ["", "a b", "../x", "a/../b", "a//b", "x?y=1", "x#y", "<script>", "a\nb", "x".repeat(300)]) {
      expect(registryUrl("NPM", bad)).toBeNull();
      expect(validPackageName(bad)).toBe(false);
    }
  });

  it("builds an osv.dev link only from a safe advisory ID", () => {
    expect(osvUrl("GHSA-aaaa-bbbb-cccc")).toBe("https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc");
    for (const bad of ["", "a b", "a/b", "x?y", "<x>", "a".repeat(101)]) expect(osvUrl(bad)).toBeNull();
    expect(validAdvisoryId("CVE-2024-0001")).toBe(true);
  });

  it("accepts ordinary version strings and rejects unsafe ones", () => {
    for (const v of ["1.2.3", "1.0.0-beta.1", "2024.1.1+build5", "1:2.0-1"]) expect(validVersion(v)).toBe(true);
    for (const v of ["", "1 2", "1/2", "1?2", "x".repeat(101)]) expect(validVersion(v)).toBe(false);
  });
});

describe("text from a registry", () => {
  it("is one line, at most 200 characters, in a title too", () => {
    const p = only({
      version: ok({ licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }),
      advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: ok({ title: `${"a\n".repeat(300)}`, aliases: [] }) }],
    });
    expect(p.advisories[0]?.title).not.toMatch(/[\r\n]/);
    expect(p.advisories[0]?.title?.length).toBeLessThanOrEqual(200);
  });
});
