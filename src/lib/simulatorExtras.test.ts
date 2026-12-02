import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { daysAgo, NOW, vitalsFixture } from "../../test/fixtures";
import { revivalScore } from "./score";
import type { VitalSigns } from "./schemas";
import { SCENARIO_IDS, scenariosFor, scoreInputsFrom, simulate, type ScenarioId } from "./simulator";
import {
  EXTRA_IDS,
  extraScenariosFor,
  remainingRisks,
  simulateWithExtras,
  type CommunityInput,
  type EcosystemInput,
  type ExtraScenarioId,
  type SimulatorExtras,
} from "./simulatorExtras";

// .kiro/specs/simulator-scenarios, Requirements 1-8 and properties P1-P8.
function dead(overrides: Partial<VitalSigns> = {}): VitalSigns {
  const base = vitalsFixture();
  const v: VitalSigns = {
    ...base,
    status: "dead",
    daysSinceLastActivity: 2000,
    activitySource: "commit",
    percentUnansweredIssues: 80,
    issueCloseRate: 20,
    activeForkCount: 1,
    hasLicense: false,
    archived: true,
    backlog: { ...base.backlog, openIssues: 12, openPullRequests: 3 },
    ciStatus: "failing",
    ...overrides,
  };
  return { ...v, revival: revivalScore(scoreInputsFrom(v), "dead") };
}
const fork = (name: string, daysOld: number, dateKind = "last-commit"): CommunityInput["findings"][number] => ({
  kind: "fork",
  dateKind,
  date: daysAgo(daysOld),
  repoFullName: name,
});
const community = (findings: CommunityInput["findings"], complete = true): CommunityInput => ({ complete, findings });
const pkg = (name: string, advisoryCount: number | null, deprecated: boolean | null) => ({ system: "NPM", name, advisoryCount, deprecated });
const eco = (...packages: EcosystemInput["packages"][number][]): EcosystemInput => ({ packages });
const ids = (s: { id: string }[]) => s.map((x) => x.id);
const find = (list: ReturnType<typeof extraScenariosFor>, id: ExtraScenarioId) => list.find((s) => s.id === id);

describe("extraScenariosFor", () => {
  it("lists nothing while the data is still loading, so the old seven stand alone", () => {
    expect(extraScenariosFor(dead(), {})).toEqual([]);
  });
  it("shows the fork scenario as unavailable when the community report did not load", () => {
    const s = find(extraScenariosFor(dead(), { community: "unavailable" }), "adopt-fork")!;
    expect(s.available).toBe(false);
    expect(s.reason).toContain("did not load");
  });
  it("offers the newest fork whose last commit by a person is newer than the freshest activity, with a hypothetical label", () => {
    const s = find(extraScenariosFor(dead(), { community: community([fork("carol/widget", 400), fork("dave/widget", 30)]) }), "adopt-fork")!;
    expect(s.available).toBe(true);
    expect(s.assumption).toContain("dave/widget");
    expect(s.assumption).toMatch(/Hypothetical/);
    expect(s.assumption).toContain("does not say the fork is good or maintained");
    expect(s.kind).toBe("score");
  });
  it("does not use a fork that is dated only by its last push, or a pull request", () => {
    const only = community([fork("carol/widget", 5, "last-push"), { kind: "pull", dateKind: "updated", date: daysAgo(2), repoFullName: "acme/widget" }]);
    const s = find(extraScenariosFor(dead(), { community: only }), "adopt-fork")!;
    expect(s.available).toBe(false);
    expect(s.reason).toContain("No community fork");
  });
  it("says a fork may exist that Séance did not see when the check was incomplete", () => {
    const s = find(extraScenariosFor(dead(), { community: community([], false) }), "adopt-fork")!;
    expect(s.available).toBe(false);
    expect(s.reason).toContain("may exist");
    expect(find(extraScenariosFor(dead(), { community: community([], true) }), "adopt-fork")!.reason).not.toContain("may exist");
  });
  it("is unavailable when the fork is not newer than the freshest activity here", () => {
    const v = dead({ daysSinceLastActivity: 10 });
    const s = find(extraScenariosFor(v, { community: community([fork("carol/widget", 50)]) }), "adopt-fork")!;
    expect(s.available).toBe(false);
  });
  it("offers the dependency scenarios only with advisories or deprecation, as risk-only, with the no-score wording", () => {
    const list = extraScenariosFor(dead(), { ecosystem: eco(pkg("widget", 2, true)) });
    const up = find(list, "update-dependencies")!;
    const rep = find(list, "replace-deprecated")!;
    expect([up.available, rep.available, up.kind, rep.kind]).toEqual([true, true, "risk-only", "risk-only"]);
    expect(up.assumption).toContain("This does not change the score. It removes these risks.");
    expect(rep.assumption).toContain("This does not change the score. It removes these risks.");
    expect(up.assumption).toContain("not this project's dependency list");
  });
  it("keeps none found, unknown and did-not-load apart", () => {
    const none = find(extraScenariosFor(dead(), { ecosystem: eco(pkg("widget", 0, false)) }), "update-dependencies")!;
    expect(none.available).toBe(false);
    expect(none.reason).toContain("none found");
    const unknown = find(extraScenariosFor(dead(), { ecosystem: eco(pkg("widget", null, null)) }), "update-dependencies")!;
    expect(unknown.reason).toContain("unknown");
    expect(unknown.reason).not.toContain("none found");
    const failed = find(extraScenariosFor(dead(), { ecosystem: "unavailable" }), "update-dependencies")!;
    expect(failed.reason).toContain("did not load");
    expect(failed.available).toBe(false);
  });
});

describe("simulateWithExtras", () => {
  it("adopting a fork changes only the days since the freshest activity, and the score by the same rules", () => {
    const v = dead();
    const extras: SimulatorExtras = { community: community([fork("dave/widget", 30)]) };
    const r = simulateWithExtras(v, ["adopt-fork"], extras);
    expect(r.extraApplied).toEqual(["adopt-fork"]);
    const expected = revivalScore({ ...scoreInputsFrom(v), daysSinceLastActivity: 30 }, v.status);
    expect(r.simulated.score).toBe(expected.score);
    expect(r.delta).toBeGreaterThan(0);
    expect(r.baseline.score).toBe(v.revival.score);
  });
  it("never makes the days worse: the fork changes nothing once fresh activity is ticked", () => {
    const v = dead();
    const extras: SimulatorExtras = { community: community([fork("dave/widget", 30)]) };
    const both = simulateWithExtras(v, ["fresh-activity", "adopt-fork"], extras);
    const fresh = simulateWithExtras(v, ["fresh-activity"], extras);
    expect(both.simulated).toEqual(fresh.simulated);
  });
  it("never changes the score for the dependency scenarios, only marks them as clearing risks", () => {
    const v = dead();
    const extras: SimulatorExtras = { ecosystem: eco(pkg("widget", 3, true)) };
    const r = simulateWithExtras(v, ["update-dependencies", "replace-deprecated"], extras);
    expect(r.simulated.score).toBe(r.baseline.score);
    expect(r.delta).toBe(0);
    expect(r.riskCleared).toEqual(["update-dependencies", "replace-deprecated"]);
  });
  it("ignores a ticked extra whose data is not there, with the reason", () => {
    const r = simulateWithExtras(dead(), ["adopt-fork"], { community: "unavailable" });
    expect(r.extraApplied).toEqual([]);
    expect(r.extraIgnored.map((x) => x.id)).toEqual(["adopt-fork"]);
    expect(r.delta).toBe(0);
  });
  it("P1: with no extras it equals the old simulate for any ticks", () => {
    fc.assert(
      fc.property(fc.subarray([...SCENARIO_IDS]), (ticked) => {
        const v = dead();
        const a = simulateWithExtras(v, ticked, {});
        const { extraApplied: _a, extraIgnored: _b, riskCleared: _c, ...same } = a;
        expect(same).toEqual(simulate(v, ticked));
      }),
    );
  });
});

describe("properties of the extras", () => {
  const vitals = fc.record({
    days: fc.option(fc.integer({ min: 0, max: 4000 }), { nil: null }),
    unanswered: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
    license: fc.boolean(),
    archived: fc.boolean(),
    open: fc.integer({ min: 0, max: 40 }),
    ci: fc.constantFrom("passing", "failing", "unknown" as const),
  });
  const make = (x: { days: number | null; unanswered: number | null; license: boolean; archived: boolean; open: number; ci: "passing" | "failing" | "unknown" }) =>
    dead({ daysSinceLastActivity: x.days, percentUnansweredIssues: x.unanswered, hasLicense: x.license, archived: x.archived, ciStatus: x.ci, backlog: { ...vitalsFixture().backlog, openIssues: x.open, openPullRequests: 0 } });
  const ticks = fc.subarray([...SCENARIO_IDS, ...EXTRA_IDS] as (ScenarioId | ExtraScenarioId)[]);
  const extrasArb = fc.record({
    forkDays: fc.option(fc.integer({ min: 0, max: 3000 }), { nil: null }),
    advisories: fc.option(fc.integer({ min: 0, max: 5 }), { nil: null }),
    deprecated: fc.option(fc.boolean(), { nil: null }),
  });
  const extrasOf = (e: { forkDays: number | null; advisories: number | null; deprecated: boolean | null }): SimulatorExtras => ({
    community: community(e.forkDays === null ? [] : [fork("dave/widget", e.forkDays)]),
    ecosystem: eco(pkg("widget", e.advisories, e.deprecated)),
  });
  it("P2: the simulated score is at least the real one and at most 100", () => {
    fc.assert(
      fc.property(vitals, ticks, extrasArb, (x, t, e) => {
        const v = make(x);
        const r = simulateWithExtras(v, t, extrasOf(e));
        expect(r.simulated.score).toBeGreaterThanOrEqual(r.baseline.score);
        expect(r.simulated.score).toBeLessThanOrEqual(100);
        expect(r.baseline.score).toBe(v.revival.score);
      }),
    );
  });
  it("P3: the dependency scenarios never change the score", () => {
    fc.assert(
      fc.property(vitals, ticks, extrasArb, (x, t, e) => {
        const v = make(x);
        const without = t.filter((i) => i !== "update-dependencies" && i !== "replace-deprecated");
        expect(simulateWithExtras(v, t, extrasOf(e)).simulated).toEqual(simulateWithExtras(v, without, extrasOf(e)).simulated);
      }),
    );
  });
  it("P4: the fork changes only daysSinceLastActivity, and only to a smaller value", () => {
    fc.assert(
      fc.property(vitals, extrasArb, (x, e) => {
        const v = make(x);
        const before = scoreInputsFrom(v);
        const r = simulateWithExtras(v, ["adopt-fork"], extrasOf(e));
        // The score only moves through the activity part.
        const others = ["issues", "forks", "license", "noBacklog", "notArchived", "ci"] as const;
        for (const k of others) expect(r.simulated.breakdown[k]).toBe(r.baseline.breakdown[k]);
        if (r.extraApplied.length > 0) {
          expect(r.simulated.breakdown.activity).toBeGreaterThanOrEqual(revivalScore(before, v.status).breakdown.activity);
        }
      }),
    );
  });
  it("P7: the order of ticks does not change the result", () => {
    fc.assert(
      fc.property(vitals, ticks, extrasArb, (x, t, e) => {
        const v = make(x);
        expect(simulateWithExtras(v, [...t].reverse(), extrasOf(e))).toEqual(simulateWithExtras(v, t, extrasOf(e)));
      }),
    );
  });
  it("P8: the vital signs and the extras passed in are not changed", () => {
    fc.assert(
      fc.property(vitals, ticks, extrasArb, (x, t, e) => {
        const v = make(x);
        const extras = extrasOf(e);
        const copyV = structuredClone(v);
        const copyE = structuredClone(extras);
        simulateWithExtras(v, t, extras);
        remainingRisks(v, t, extras);
        extraScenariosFor(v, extras);
        expect(v).toEqual(copyV);
        expect(extras).toEqual(copyE);
      }),
    );
  });
  it("P6: ticking a score scenario removes its own risk line and never adds a line", () => {
    fc.assert(
      fc.property(vitals, ticks, extrasArb, (x, t, e) => {
        const v = make(x);
        const extras = extrasOf(e);
        const before = new Set(ids(remainingRisks(v, [], extras).remaining));
        for (const line of remainingRisks(v, t, extras).remaining) expect(before.has(line.id)).toBe(true);
      }),
    );
  });
});

describe("remainingRisks", () => {
  it("lists what is still true from real data, each line with a next step", () => {
    const v = dead();
    const { remaining } = remainingRisks(v, [], { ecosystem: eco(pkg("widget", 2, false)) });
    expect(ids(remaining)).toEqual(expect.arrayContaining(["archived", "license", "ci", "issues", "backlog", "activity", "advisories", "test-coverage"]));
    for (const line of remaining) {
      expect(line.text.length).toBeGreaterThan(0);
      expect(line.next.length).toBeGreaterThan(0);
    }
    expect(remaining.find((l) => l.id === "archived")!.text).toBe("Still archived on GitHub, so it is read-only.");
    expect(remaining.find((l) => l.id === "advisories")!.text).toContain("npm package widget (2 advisories)");
  });
  it("drops the line of a ticked score scenario, and keeps the others", () => {
    const { remaining } = remainingRisks(dead(), ["license", "unarchive", "fix-ci"], {});
    expect(ids(remaining)).not.toContain("license");
    expect(ids(remaining)).not.toContain("archived");
    expect(ids(remaining)).not.toContain("ci");
    expect(ids(remaining)).toContain("issues");
  });
  it("moves advisory lines to the cleared list when the risk-only scenario is ticked, as hypothetical", () => {
    const extras: SimulatorExtras = { ecosystem: eco(pkg("widget", 2, true)) };
    const r = remainingRisks(dead(), ["update-dependencies"], extras);
    expect(ids(r.remaining)).not.toContain("advisories");
    expect(ids(r.remaining)).toContain("deprecated");
    expect(r.cleared).toHaveLength(1);
    expect(r.cleared[0]).toMatch(/^Hypothetically cleared: Known security advisories/);
  });
  it("P5: shows no advisory risk when none were found, and an unknown line when the data is unknown or did not load", () => {
    const none = remainingRisks(dead(), [], { ecosystem: eco(pkg("widget", 0, false)) });
    expect(ids(none.remaining)).not.toContain("advisories");
    expect(ids(none.remaining)).not.toContain("registry");
    const unknown = remainingRisks(dead(), [], { ecosystem: eco(pkg("widget", null, null)) });
    expect(ids(unknown.remaining)).not.toContain("advisories");
    expect(unknown.remaining.filter((l) => l.kind === "unknown").map((l) => l.id)).toEqual(expect.arrayContaining(["advisories-unknown", "deprecated-unknown"]));
    for (const data of ["unavailable", undefined] as const) {
      const r = remainingRisks(dead(), [], data ? { ecosystem: data } : {});
      const line = r.remaining.find((l) => l.id === "registry")!;
      expect(line.kind).toBe("unknown");
      expect(ids(r.remaining)).not.toContain("advisories");
    }
  });
  it("always says test coverage is not measured, and keeps unknown inputs unknown", () => {
    const v = dead({ percentUnansweredIssues: null, daysSinceLastActivity: null, ciStatus: "unknown", hasLicense: true, archived: false });
    const { remaining } = remainingRisks(v, [], {});
    expect(remaining.find((l) => l.id === "test-coverage")!.text).toBe("Test coverage: not measured. Séance does not measure it.");
    expect(remaining.find((l) => l.id === "issues")!.kind).toBe("unknown");
    expect(remaining.find((l) => l.id === "activity")!.kind).toBe("unknown");
    expect(remaining.find((l) => l.id === "ci")!.kind).toBe("unknown");
  });
  it("shows no risk line for a part that is fine", () => {
    const v = dead({ percentUnansweredIssues: 0, daysSinceLastActivity: 10, ciStatus: "passing", hasLicense: true, archived: false, backlog: { ...vitalsFixture().backlog, openIssues: 1, openPullRequests: 0 } });
    expect(ids(remainingRisks(v, [], {}).remaining)).toEqual(["registry", "test-coverage"]);
  });
  it("scenariosFor of the old list is untouched by the extras", () => {
    expect(scenariosFor(dead()).map((s) => s.id)).toEqual([...SCENARIO_IDS]);
    expect(NOW.getTime()).toBeGreaterThan(0);
  });
});
