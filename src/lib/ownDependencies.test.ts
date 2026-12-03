import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ManifestPackage } from "./manifest/types";
import {
  advisoryKeyOf,
  buildOwnDependencies,
  keyOf,
  MAX_OWN_ROWS,
  ownDependenciesReportSchema,
  packagesToLookUp,
  type LatestAnswer,
  type OwnInput,
} from "./ownDependencies";

// .kiro/specs/own-dependencies, Requirements 2 to 4 and properties P1 to P8.
const NOW = new Date("2026-12-03T00:00:00.000Z");
const pkg = (name: string, o: Partial<ManifestPackage> = {}): ManifestPackage => ({
  ecosystem: "NPM",
  name,
  requested: "^1.0.0",
  installed: null,
  kind: "runtime",
  privateOrLocal: false,
  ...o,
});
const input = (o: Partial<OwnInput> = {}): OwnInput => ({
  owner: "acme",
  repo: "widget",
  now: NOW,
  state: "ready",
  format: "package.json",
  packages: [],
  devCount: 0,
  latest: new Map(),
  advisories: new Map(),
  complete: true,
  ...o,
});
const latest = (name: string, version: string | null, eco = "NPM"): [string, LatestAnswer] => [keyOf(eco, name), { status: "ok", version }];

describe("the status of each row", () => {
  it("is current when the exact installed version is the latest published", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("left-pad", { installed: "1.3.0" })], latest: new Map([latest("left-pad", "1.3.0")]) }));
    expect(r.rows[0]).toMatchObject({ status: "current", installed: "1.3.0", latest: "1.3.0" });
  });
  it("is behind when the exact installed version differs, and does not say by how much", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("lodash", { installed: "4.17.20" })], latest: new Map([latest("lodash", "4.17.21")]) }));
    expect(r.rows[0]?.status).toBe("behind");
    expect(r.rows[0]?.recommendation).toContain("does not say how far behind");
  });
  it("is range when only a range is declared, with the latest shown and no installed version", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("express", { requested: "^4.19.2" })], latest: new Map([latest("express", "4.21.0")]) }));
    expect(r.rows[0]).toMatchObject({ status: "range", installed: null, latest: "4.21.0", advisories: { state: "not-checked", count: null } });
    expect(r.rows[0]?.recommendation).toContain("installed version is unknown");
  });
  it("is unknown when the registry did not answer, and says so", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("ghost", { installed: "1.0.0" })], latest: new Map([[keyOf("NPM", "ghost"), { status: "unavailable" }]]) }));
    expect(r.rows[0]?.status).toBe("unknown");
    expect(r.rows[0]?.recommendation).toContain("did not answer");
  });
  it("is unknown, with a check-the-name note, when the registry does not list the package", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("nope", { installed: "1.0.0" })], latest: new Map([[keyOf("NPM", "nope"), { status: "not-found" }]]) }));
    expect(r.rows[0]?.status).toBe("unknown");
    expect(r.rows[0]?.recommendation).toContain("does not list this package");
  });
  it("treats an invalid version string as unknown, never as a version", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("odd", { installed: "1.0.0" })], latest: new Map([latest("odd", "bad version!")]) }));
    expect(r.rows[0]?.status).toBe("unknown");
    expect(r.rows[0]?.latest).toBeNull();
  });
  it("is private, with no link, no version and no lookup, for a local spec", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("mine", { privateOrLocal: true, requested: "file:../mine", installed: "9.9.9" })], latest: new Map([latest("mine", "1.0.0")]) }));
    expect(r.rows[0]).toMatchObject({ status: "private", installed: null, latest: null, url: null, advisories: { state: "not-checked" } });
    expect(r.counts.private).toBe(1);
  });
});

describe("advisories", () => {
  it("are read for the exact installed version only", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("lodash", { installed: "4.17.20" })], latest: new Map([latest("lodash", "4.17.21")]), advisories: new Map([[advisoryKeyOf("NPM", "lodash", "4.17.20"), 4]]) }));
    expect(r.rows[0]?.advisories).toEqual({ state: "found", count: 4 });
    expect(r.counts.withAdvisories).toBe(1);
    expect(r.rows[0]?.recommendation).toContain("4 known advisories");
  });
  it("says none only for a count of zero, and unknown when the OSV request failed", () => {
    const none = buildOwnDependencies(input({ packages: [pkg("a", { installed: "1.0.0" })], latest: new Map([latest("a", "1.0.0")]), advisories: new Map([[advisoryKeyOf("NPM", "a", "1.0.0"), 0]]) }));
    expect(none.rows[0]?.advisories.state).toBe("none");
    const failed = buildOwnDependencies(input({ packages: [pkg("a", { installed: "1.0.0" })], latest: new Map([latest("a", "1.0.0")]), advisories: new Map([[advisoryKeyOf("NPM", "a", "1.0.0"), null]]) }));
    expect(failed.rows[0]?.advisories.state).toBe("unknown");
    expect(failed.rows[0]?.recommendation).toContain("Advisories unknown");
    expect(failed.rows[0]?.recommendation).not.toContain("No advisories found");
  });
});

describe("bounds and the report", () => {
  it("shows at most 25 rows, and counts the rest as skipped", () => {
    const many = Array.from({ length: 40 }, (_, i) => pkg(`p${i}`, { installed: "1.0.0" }));
    const r = buildOwnDependencies(input({ packages: many }));
    expect(r.rows).toHaveLength(MAX_OWN_ROWS);
    expect(r.skipped).toBe(40 - MAX_OWN_ROWS);
    expect(r.rows.length + r.skipped).toBe(r.runtimeCount);
  });
  it("looks up only public packages among the first 25", () => {
    const many = Array.from({ length: 30 }, (_, i) => pkg(`p${i}`, { privateOrLocal: i === 2 }));
    const names = packagesToLookUp(many).map((p) => p.name);
    expect(names).toHaveLength(24);
    expect(names).not.toContain("p2");
    expect(names).not.toContain("p26");
  });
  it("gives a report that passes its schema, for an empty manifest and for a missing one", () => {
    expect(ownDependenciesReportSchema.safeParse(buildOwnDependencies(input())).success).toBe(true);
    const none = buildOwnDependencies(input({ state: "no-manifest", format: null, complete: true }));
    expect(none.state).toBe("no-manifest");
    expect(none.rows).toEqual([]);
  });
  it("gives a link only to the npm or PyPI page of a valid name", () => {
    const r = buildOwnDependencies(input({ packages: [pkg("left-pad", { installed: "1.3.0" }), pkg("requests", { ecosystem: "PYPI", installed: "2.0.0" })], latest: new Map([latest("left-pad", "1.3.0"), latest("requests", "2.0.0", "PYPI")]) }));
    expect(r.rows[0]?.url).toBe("https://www.npmjs.com/package/left-pad");
    expect(r.rows[1]?.url).toBe("https://pypi.org/project/requests/");
  });
});

describe("properties", () => {
  const versionArb = fc.stringMatching(/^[0-9]{1,2}\.[0-9]{1,2}\.[0-9]{1,2}$/);
  const packageArb = fc.record({
    name: fc.stringMatching(/^[a-z][a-z0-9-]{0,12}$/),
    installed: fc.option(versionArb, { nil: null }),
    privateOrLocal: fc.boolean(),
    answer: fc.constantFrom<"same" | "other" | "unavailable" | "absent">("same", "other", "unavailable", "absent"),
    osv: fc.option(fc.integer({ min: 0, max: 5 }), { nil: null }),
  });

  function fromArbitrary(items: { name: string; installed: string | null; privateOrLocal: boolean; answer: string; osv: number | null }[]): OwnInput {
    const packages = items.map((it) => pkg(it.name, { installed: it.installed, privateOrLocal: it.privateOrLocal, requested: it.installed === null ? "^1.0.0" : it.installed }));
    const latestMap = new Map<string, LatestAnswer>();
    const advisories = new Map<string, number | null>();
    for (const it of items) {
      if (it.answer === "same" && it.installed) latestMap.set(keyOf("NPM", it.name), { status: "ok", version: it.installed });
      if (it.answer === "other") latestMap.set(keyOf("NPM", it.name), { status: "ok", version: "9.9.9" });
      if (it.answer === "unavailable") latestMap.set(keyOf("NPM", it.name), { status: "unavailable" });
      if (it.installed) advisories.set(advisoryKeyOf("NPM", it.name, it.installed), it.osv);
    }
    return input({ packages, latest: latestMap, advisories });
  }

  it("P1: current only when the exact installed and latest versions are equal", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.every((row) => row.status !== "current" || (row.installed !== null && row.installed === row.latest));
      }),
    );
  });
  it("P2: an unknown latest version is never current or behind", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.every((row) => row.latest !== null || (row.status !== "current" && row.status !== "behind"));
      }),
    );
  });
  it("P3: a range row shows no installed version and checks no advisory", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.every((row) => row.status !== "range" || (row.installed === null && row.advisories.state === "not-checked"));
      }),
    );
  });
  it("P4: a private row has no version, no link and no advisory check", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.every((row) => row.status !== "private" || (row.installed === null && row.latest === null && row.url === null && row.advisories.state === "not-checked"));
      }),
    );
  });
  it("P5: at most 25 rows, and rows plus skipped equal the runtime packages", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 60 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.length <= MAX_OWN_ROWS && r.rows.length + r.skipped === r.runtimeCount;
      }),
    );
  });
  it("P6: an advisory state of none needs a count of zero, and a failed request is never none", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        return r.rows.every((row) => row.advisories.state !== "none" || row.advisories.count === 0);
      }),
    );
  });
  it("P7: every link is a registry page for a valid name, and the report passes the schema", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 30 }), (items) => {
        const r = buildOwnDependencies(fromArbitrary(items));
        const linksOk = r.rows.every((row) => row.url === null || /^https:\/\/www\.npmjs\.com\/package\/[a-z][a-z0-9-]*$/.test(row.url));
        return linksOk && ownDependenciesReportSchema.safeParse(r).success;
      }),
    );
  });
  it("P8: the same input and time give the same output", () => {
    fc.assert(
      fc.property(fc.array(packageArb, { maxLength: 20 }), (items) => {
        const a = JSON.stringify(buildOwnDependencies(fromArbitrary(items)));
        const b = JSON.stringify(buildOwnDependencies(fromArbitrary(items)));
        return a === b;
      }),
    );
  });
});