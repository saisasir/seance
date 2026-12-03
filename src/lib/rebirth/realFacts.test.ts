import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { vitalsFixture } from "../../../test/fixtures";
import { depRow, depsFixture, depsState } from "../../../test/ownDepsFixtures";
import type { VitalSigns } from "../schemas";
import { archaeologyRows, conditionEvidence, dependencyNames, rulesReading, stageOneFacts } from "./realFacts";

const v = (): VitalSigns => vitalsFixture();

describe("stageOneFacts", () => {
  it("has the six facts, with no values until a repository is loaded", () => {
    const boxes = stageOneFacts(null);
    expect(boxes.map((b) => b.label)).toEqual(["Stars", "Forks", "Created", "Last pushed", "License", "Archived"]);
    for (const b of boxes) expect(b.value).toBeNull();
  });

  it("gives the real values for a loaded repository", () => {
    const boxes = Object.fromEntries(stageOneFacts(v()).map((b) => [b.label, b.value]));
    expect(boxes).toEqual({ Stars: "120", Forks: "14", Created: "2015-03-01", "Last pushed": boxes["Last pushed"], License: "MIT", Archived: "No" });
    expect(boxes["Last pushed"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("puts thousands separators in big counts", () => {
    const base = v();
    const boxes = stageOneFacts({ ...base, metadata: { ...base.metadata, stars: 60673, forks: 17144 } });
    expect(boxes[0]?.value).toBe("60,673");
    expect(boxes[1]?.value).toBe("17,144");
  });

  it("says Unknown for a missing push date, and names each kind of missing license", () => {
    const base = v();
    expect(stageOneFacts({ ...base, metadata: { ...base.metadata, pushedAt: null } })[3]?.value).toBe("Unknown");
    expect(stageOneFacts({ ...base, metadata: { ...base.metadata, license: null } })[4]?.value).toBe("None found");
    expect(stageOneFacts({ ...base, metadata: { ...base.metadata, license: { spdxId: "NOASSERTION", name: "Other" } } })[4]?.value).toBe("Unidentified");
    expect(stageOneFacts({ ...base, archived: true })[5]?.value).toBe("Yes");
  });
});

describe("conditionEvidence", () => {
  it("has the six kinds of evidence with no lines until a repository is loaded", () => {
    const boxes = conditionEvidence(null);
    expect(boxes).toHaveLength(6);
    for (const b of boxes) expect(b.line).toBeNull();
    expect(rulesReading(null)).toBeNull();
  });

  it("measures each kind from the repository, and leaves the last to the AI", () => {
    const lines = conditionEvidence({ ...v(), archived: true, percentUnansweredIssues: 67, distinctContributors12m: 0, readmeSignal: "deprecated" }).map((b) => b.line);
    expect(lines[0]).toMatch(/^commit \d{4}-\d{2}-\d{2} · release (none|\d{4}-\d{2}-\d{2})$/);
    expect(lines[1]).toBe("0 authors in the last 12 months");
    expect(lines[2]).toBe("67% unanswered · 1 PRs open");
    expect(lines[3]).toBe("Archived by the owner");
    expect(lines[4]).toBe("README says deprecated");
    expect(lines[5]).toBe("Séance cannot judge this. The AI does.");
  });

  it("says unknown, never zero, for what GitHub did not give", () => {
    const lines = conditionEvidence({ ...v(), lastRealCommitDate: null, distinctContributors12m: null, percentUnansweredIssues: null, lastReleaseDate: null, unavailableSignals: ["release"], readme: null }).map((b) => b.line);
    expect(lines[0]).toBe("no person commit found · release unknown");
    expect(lines[1]).toBe("authors in 12 months: unknown");
    expect(lines[2]).toContain("unanswered: unknown");
    expect(lines[4]).toBe("no README found");
  });

  it("reports Séance's own rules as the reading, not as the AI's answer", () => {
    expect(rulesReading({ ...v(), status: "dead" })).toBe("dead");
    expect(rulesReading({ ...v(), status: "complete" })).toBe("complete");
  });
});

describe("archaeologyRows: what Séance itself read", () => {
  const rows = (vitals: VitalSigns | null, deps?: Parameters<typeof archaeologyRows>[1]) => archaeologyRows(vitals, deps);

  it("has the six places to look, with no readings until a repository is loaded", () => {
    const r = rows(null);
    expect(r.map((x) => x.name)).toEqual(["README and docs", "Manifests and lockfiles", "Directory structure", "Source and key modules", "Tests, CI and build files", "History and releases"]);
    for (const x of r) expect(x.reading).toBeNull();
  });

  it("never claims to have read the folder tree or the source code", () => {
    for (const deps of [undefined, null, depsFixture(), depsState("no-manifest")]) {
      const r = rows(v(), deps);
      expect(r[2]).toMatchObject({ name: "Directory structure", reading: "not read by Séance", read: false });
      expect(r[3]).toMatchObject({ name: "Source and key modules", reading: "not read by Séance", read: false });
    }
  });

  it("states the README read, and says so when there is none", () => {
    const withReadme = rows({ ...v(), readme: { text: "x".repeat(4454), truncated: false } }, null)[0];
    expect(withReadme).toMatchObject({ reading: "read 4,454 characters", read: true });
    expect(rows({ ...v(), readme: { text: "x".repeat(6000), truncated: true } }, null)[0]?.reading).toBe("read 6,000 characters, cut at 6,000");
    expect(rows({ ...v(), readme: null }, null)[0]).toMatchObject({ reading: "no README found", read: true });
  });

  it("states what the dependency files gave, and each way they failed", () => {
    expect(rows(v(), depsFixture())[1]).toMatchObject({ reading: "read package.json: 2 runtime, 5 dev", read: true });
    expect(rows(v(), depsState("no-manifest"))[1]).toMatchObject({ reading: "none found at the root", read: true });
    expect(rows(v(), depsState("unreadable"))[1]).toMatchObject({ reading: "found, but unreadable", read: false });
    expect(rows(v(), depsState("unavailable"))[1]).toMatchObject({ reading: "unknown: GitHub did not answer", read: false });
    expect(rows(v(), null)[1]).toMatchObject({ reading: "not read", read: false });
    expect(rows(v(), undefined)[1]).toMatchObject({ reading: "not read", read: false });
  });

  it("counts the commits sampled and the CI state, and says unknown when it is", () => {
    const r = rows({ ...v(), ciStatus: "unknown", lastReleaseDate: null, unavailableSignals: [] }, null);
    expect(r[4]).toMatchObject({ reading: "CI unknown (GitHub Actions only)", read: false });
    expect(r[5]?.reading).toMatch(/^\d+ commits sampled · release none$/);
    expect(rows({ ...v(), ciStatus: "failing" }, null)[4]).toMatchObject({ reading: "CI on the default branch: failing", read: true });
  });
});

describe("dependencyNames", () => {
  it("lists the names with the version as written, and counts what was left out", () => {
    expect(dependencyNames(depsFixture())).toEqual({ names: ["left-pad ^1.3.0", "lodash 4.17.21"], more: 0 });
    const rows = Array.from({ length: 20 }, (_, i) => depRow(`p${i}`, "1.0.0"));
    expect(dependencyNames(depsFixture({ runtimeCount: 30, rows }), 12)).toMatchObject({ more: 18 });
    expect(dependencyNames(depsFixture({ runtimeCount: 30, rows }), 12)?.names).toHaveLength(12);
  });

  it("gives nothing unless the manifest was actually read", () => {
    expect(dependencyNames(null)).toBeNull();
    expect(dependencyNames(undefined)).toBeNull();
    for (const state of ["no-manifest", "unreadable", "unavailable"] as const) expect(dependencyNames(depsState(state))).toBeNull();
  });

  it("never shows more than the cap, whatever the report holds", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 25 }), fc.integer({ min: 1, max: 20 }), (n, max) => {
        const rows = Array.from({ length: n }, (_, i) => depRow(`p${i}`, "1.0.0"));
        const out = dependencyNames(depsFixture({ runtimeCount: n, rows }), max);
        expect(out?.names.length).toBeLessThanOrEqual(max);
        expect((out?.names.length ?? 0) + (out?.more ?? 0)).toBe(n);
      }),
    );
  });
});
