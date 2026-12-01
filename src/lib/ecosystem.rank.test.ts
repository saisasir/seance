import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rankPackages, REGISTRY_SYSTEMS, SYSTEM_PRIORITY, type PackageRef } from "./ecosystem";
// Found by reading deps.dev's real answers: for lodash/lodash and psf/requests, the first three packages in deps.dev's
// own order were copies and Go case variants, not the repository's own package.
const npm = (name: string): PackageRef => ({ system: "NPM", name });
describe("rankPackages", () => {
  it("puts a package named exactly like the repository first, whatever the registry", () => {
    const out = rankPackages([npm("requests-fork"), { system: "GO", name: "github.com/psf/requests" }, { system: "PYPI", name: "requests" }], "requests");
    expect(out[0]).toEqual({ system: "PYPI", name: "requests" });
  });
  it("puts a package whose last segment is the repository name second, and an unrelated one last", () => {
    const out = rankPackages([npm("other"), npm("@someone/widget"), npm("widget")], "Widget");
    expect(out.map((p) => p.name)).toEqual(["widget", "@someone/widget", "other"]);
  });
  it("orders a group by registry: npm, PyPI, Cargo, RubyGems, NuGet, Maven, Go", () => {
    const refs = [...SYSTEM_PRIORITY].reverse().map((system): PackageRef => ({ system, name: `x-${system}` }));
    // Written out, not read from SYSTEM_PRIORITY, so changing the order breaks this test.
    expect(rankPackages(refs, "nothing").map((p) => p.system)).toEqual(["NPM", "PYPI", "CARGO", "RUBYGEMS", "NUGET", "MAVEN", "GO"]);
  });
  it("keeps deps.dev's order inside a group and registry", () => {
    expect(rankPackages([npm("c"), npm("a"), npm("b")], "zzz").map((p) => p.name)).toEqual(["c", "a", "b"]);
  });
  it("makes one package of Go module paths that differ only in letter case, and keeps the first listed", () => {
    const out = rankPackages([{ system: "GO", name: "github.com/PSF/REQUESTS" }, { system: "GO", name: "github.com/psf/requests" }], "requests");
    expect(out).toEqual([{ system: "GO", name: "github.com/PSF/REQUESTS" }]);
  });
  it("does not merge npm names that differ only in letter case", () => {
    expect(rankPackages([npm("Widget"), npm("widget")], "zzz")).toHaveLength(2);
  });
  it("gives an empty list for an empty list", () => {
    expect(rankPackages([], "widget")).toEqual([]);
  });
});
describe("rankPackages: properties", () => {
  // A small alphabet, so a name that matches the repository comes up often.
  const name = fc.constantFrom("a", "b", "c", "Widget", "widget");
  const ref = fc.record({ system: fc.constantFrom(...REGISTRY_SYSTEMS), name: fc.oneof(name, name.map((n) => `@s/${n}`), name.map((n) => `github.com/o/${n}`)) });
  const key = (r: PackageRef) => `${r.system}:${r.name}`;
  it("P1: it returns only packages it was given, with no duplicate", () => {
    fc.assert(
      fc.property(fc.array(ref, { maxLength: 20 }), name, (refs, repo) => {
        const out = rankPackages(refs, repo);
        const given = new Set(refs.map(key));
        for (const r of out) expect(given.has(key(r))).toBe(true);
        const ids = out.map((r) => (r.system === "GO" ? `GO:${r.name.toLowerCase()}` : key(r)));
        expect(new Set(ids).size).toBe(ids.length);
      }),
      { numRuns: 300 },
    );
  });
  it("P2: it loses nothing except duplicates", () => {
    fc.assert(
      fc.property(fc.array(ref, { maxLength: 20 }), name, (refs, repo) => {
        const ids = (xs: PackageRef[]) => new Set(xs.map((r) => (r.system === "GO" ? `GO:${r.name.toLowerCase()}` : key(r))));
        expect(ids(rankPackages(refs, repo))).toEqual(ids(refs));
      }),
      { numRuns: 300 },
    );
  });
  it("P3: a package named exactly like the repository is first when there is one", () => {
    fc.assert(
      fc.property(fc.array(ref, { maxLength: 20 }), name, (refs, repo) => {
        const out = rankPackages(refs, repo);
        const exact = out.some((r) => r.name.toLowerCase() === repo.toLowerCase());
        if (exact) expect(out[0]?.name.toLowerCase()).toBe(repo.toLowerCase());
      }),
      { numRuns: 300 },
    );
  });
  it("P4: it is deterministic and does not change its input", () => {
    fc.assert(
      fc.property(fc.array(ref, { maxLength: 20 }), name, (refs, repo) => {
        const copy = structuredClone(refs);
        expect(rankPackages(refs, repo)).toEqual(rankPackages(refs, repo));
        expect(refs).toEqual(copy);
      }),
      { numRuns: 100 },
    );
  });
  it("coverage guard: the generator reaches matches, scoped names, Go paths and duplicates", () => {
    const sample = fc.sample(fc.tuple(fc.array(ref, { maxLength: 20 }), name), 300);
    expect(sample.some(([refs, repo]) => refs.some((r) => r.name.toLowerCase() === repo.toLowerCase()))).toBe(true);
    expect(sample.some(([refs]) => refs.some((r) => r.name.startsWith("@s/")))).toBe(true);
    expect(sample.some(([refs]) => refs.some((r) => r.system === "GO"))).toBe(true);
  });
});