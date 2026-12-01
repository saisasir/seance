import { describe, expect, it } from "vitest";
import { NOW, ok, publishedDaysAgo, rawPackage, rawRecord, UNAVAILABLE } from "../../test/ecosystemFixtures";
import { buildEcosystemRecord, type RawPackage } from "./ecosystem";
// Gaps the test-reviewer found in .kiro/specs/ecosystem-record. Each test fails if the matching rule is taken out.
const only = (p: Partial<RawPackage>) => buildEcosystemRecord({ owner: "acme", repo: "widget" }, rawRecord({ packages: [rawPackage(p)] }), NOW).packages[0]!;
const ids = (p: { signals: { id: string }[] }) => p.signals.map((s) => s.id);
describe("wide use", () => {
  it("fires for a widely used package whose only problem is an advisory", () => {
    const p = only({ version: ok({ publishedAt: publishedDaysAgo(5), licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }), downloads: ok(500_000) });
    expect(ids(p)).toContain("wide-use");
  });
});
describe("dates", () => {
  it("gives an age of 0, not a negative one, for a publish date after now", () => {
    const p = only({ version: ok({ publishedAt: "2026-07-01T00:00:00Z", licenses: ["MIT"] }) });
    expect(p.ageDays).toBe(0);
  });
  it("prefers the version request over the package listing, for the date and for deprecation", () => {
    const p = only({
      package: ok({ versions: [{ versionKey: { version: "1.2.0" }, publishedAt: "2020-01-01T00:00:00Z", isDefault: true, isDeprecated: false }] }),
      version: ok({ publishedAt: "2026-06-10T00:00:00Z", isDeprecated: true, deprecatedReason: "moved", licenses: ["MIT"] }),
    });
    expect(p.publishedAt).toBe("2026-06-10T00:00:00.000Z");
    expect(p.deprecated).toBe(true);
  });
  it("falls back to the package listing when the version request failed, and then says nothing about the licence", () => {
    const p = only({
      package: ok({ versions: [{ versionKey: { version: "1.2.0" }, publishedAt: "2020-01-01T00:00:00Z", isDefault: true, isDeprecated: true }] }),
      version: UNAVAILABLE,
    });
    expect(p.publishedAt).toBe("2020-01-01T00:00:00.000Z");
    expect(p.deprecated).toBe(true);
    expect(p.licenses).toBeNull();
  });
});
describe("signal order", () => {
  it("lists every signal in the order of the spec", () => {
    const p = only({
      version: ok({ isDeprecated: true, publishedAt: publishedDaysAgo(900), licenses: [], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }),
      downloads: ok(500_000),
    });
    expect(ids(p)).toEqual(["deprecated", "advisories", "stale", "license", "wide-use"]);
  });
});
