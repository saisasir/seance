import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { vitalsFixture } from "../../test/fixtures";
import { revivalScore, SCORE_MAX } from "./score";
import type { VitalSigns } from "./schemas";
import { baselineMatches, SCENARIO_IDS, scenariosFor, scoreInputsFrom, simulate, type ScenarioId } from "./simulator";
// .kiro/specs/resurrection-simulator. A vital-signs value whose score is rebuilt from its own inputs, so the baseline matches.
type Knobs = {
  days: number | null;
  unanswered: number | null;
  closeRate: number | null;
  forks: number;
  license: boolean;
  archived: boolean;
  openIssues: number;
  openPulls: number;
  ci: "passing" | "failing" | "unknown";
};
const DEAD: Knobs = { days: 2000, unanswered: 80, closeRate: 20, forks: 1, license: false, archived: true, openIssues: 12, openPulls: 3, ci: "failing" };
function make(k: Partial<Knobs> = {}): VitalSigns {
  const n = { ...DEAD, ...k };
  const base = vitalsFixture();
  const v: VitalSigns = {
    ...base,
    status: "dead",
    daysSinceLastActivity: n.days,
    percentUnansweredIssues: n.unanswered,
    issueCloseRate: n.closeRate,
    activeForkCount: n.forks,
    hasLicense: n.license,
    archived: n.archived,
    backlog: { ...base.backlog, openIssues: n.openIssues, openPullRequests: n.openPulls },
    ciStatus: n.ci,
  };
  return { ...v, revival: revivalScore(scoreInputsFrom(v), "dead") };
}
const ids = (r: ReturnType<typeof simulate>) => r.applied;
describe("scoreInputsFrom and baselineMatches", () => {
  it("rebuilds the inputs the real score used, so the baseline matches", () => {
    const v = make();
    expect(baselineMatches(v)).toBe(true);
    expect(scoreInputsFrom(v).backlog).toBe(15);
  });
  it("says the baseline does not match when the page score cannot be rebuilt", () => {
    const v = make();
    expect(baselineMatches({ ...v, revival: { ...v.revival, score: v.revival.score + 1 } })).toBe(false);
    expect(baselineMatches({ ...v, revival: { ...v.revival, breakdown: { ...v.revival.breakdown, ci: v.revival.breakdown.ci + 1 } } })).toBe(false);
  });
});
describe("scenariosFor", () => {
  it("offers every scenario for a project that needs them all", () => {
    const list = scenariosFor(make());
    expect(list.map((s) => s.id)).toEqual([...SCENARIO_IDS]);
    expect(list.every((s) => s.available)).toBe(true);
  });
  it.each([
    ["license", { license: true }, "It already has a license."],
    ["fresh-activity", { days: 0 }, "There is activity today already."],
    ["answer-issues", { unanswered: 0 }, "No sampled issue is waiting for a reply."],
    ["triage-backlog", { openIssues: 2, openPulls: 1 }, "The backlog is 3 or fewer already."],
    ["fix-ci", { ci: "passing" as const }, "The CI already passes."],
    ["unarchive", { archived: false }, "It is not archived."],
  ] as const)("marks %s unavailable, with the reason, when it could change nothing", (id, knobs, reason) => {
    const s = scenariosFor(make(knobs)).find((x) => x.id === id);
    expect(s).toMatchObject({ available: false, reason });
  });
  it("keeps a scenario available when the input is unknown", () => {
    const list = scenariosFor(make({ days: null, unanswered: null, ci: "unknown" }));
    for (const id of ["fresh-activity", "answer-issues", "fix-ci"] as const) expect(list.find((s) => s.id === id)?.available).toBe(true);
  });
  it("explains that test coverage is not measured", () => {
    const s = scenariosFor(make()).find((x) => x.id === "test-coverage");
    expect(s).toMatchObject({ available: true, measured: false });
    expect(s?.reason).toBe("Not measured: Séance does not measure test coverage, so this changes nothing.");
  });
});
describe("simulate", () => {
  it("gives the real score back when nothing is ticked", () => {
    const v = make();
    const r = simulate(v, []);
    expect(r.simulated).toEqual(r.baseline);
    expect(r.baseline.score).toBe(v.revival.score);
    expect(r.delta).toBe(0);
  });
  it("adds exactly the points of the part each ticked fix touches", () => {
    const v = make();
    const base = v.revival.breakdown;
    const r = simulate(v, ["license", "fix-ci", "unarchive", "fresh-activity"]);
    expect(r.parts.find((p) => p.key === "license")).toMatchObject({ before: 0, after: 10 });
    expect(r.parts.find((p) => p.key === "ci")).toMatchObject({ before: 0, after: 10 });
    expect(r.parts.find((p) => p.key === "notArchived")).toMatchObject({ before: 0, after: 10 });
    expect(r.parts.find((p) => p.key === "activity")).toMatchObject({ before: 0, after: 25 });
    expect(r.parts.find((p) => p.key === "forks")?.after).toBe(base.forks);
    expect(r.delta).toBe(55);
    expect(r.simulated.score).toBe(v.revival.score + 55);
  });
  it("answers the issues: unanswered 0 percent gives the full 12 points of responsiveness", () => {
    const r = simulate(make({ closeRate: 0 }), ["answer-issues"]);
    expect(r.simulated.breakdown.issues).toBe(12);
  });
  it("triages the backlog to 3, which earns 10 of 15 points, and never raises a small backlog", () => {
    expect(simulate(make(), ["triage-backlog"]).simulated.breakdown.noBacklog).toBe(10);
    const small = simulate(make({ openIssues: 1, openPulls: 0 }), ["triage-backlog"]);
    expect(small.ignored).toEqual([{ id: "triage-backlog", reason: "The backlog is 3 or fewer already." }]);
    expect(small.delta).toBe(0);
  });
  it("lists a ticked fix that changes nothing as ignored, with the reason", () => {
    const r = simulate(make({ license: true }), ["license"]);
    expect(r.ignored).toEqual([{ id: "license", reason: "It already has a license." }]);
    expect(r.applied).toEqual([]);
  });
  it("never changes the score for test coverage, and lists it as not measured", () => {
    const v = make();
    const r = simulate(v, ["test-coverage"]);
    expect(r.notMeasured).toEqual(["test-coverage"]);
    expect(r.applied).toEqual([]);
    expect(r.delta).toBe(0);
  });
  it("uses the label rules of the real score", () => {
    const r = simulate(make(), [...SCENARIO_IDS]);
    expect(r.baseline.label).toBe("Let it rest");
    expect(r.simulated.score).toBeGreaterThanOrEqual(70);
    expect(r.simulated.label).toBe("Easy to revive");
  });
  it("does not change the vital signs it was given", () => {
    const v = make();
    const copy = structuredClone(v);
    simulate(v, [...SCENARIO_IDS]);
    expect(v).toEqual(copy);
  });
});
describe("simulate: properties", () => {
  const knobs = fc.record({
    days: fc.option(fc.integer({ min: 0, max: 6000 }), { nil: null }),
    unanswered: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
    closeRate: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
    forks: fc.integer({ min: 0, max: 5 }),
    license: fc.boolean(),
    archived: fc.boolean(),
    openIssues: fc.integer({ min: 0, max: 80 }),
    openPulls: fc.integer({ min: 0, max: 40 }),
    ci: fc.constantFrom("passing", "failing", "unknown"),
  });
  const ticks = fc.subarray([...SCENARIO_IDS]);
  it("P1: nothing ticked gives the real score", () => {
    fc.assert(
      fc.property(knobs, (k) => {
        const r = simulate(make(k), []);
        expect(r.simulated.score).toBe(r.baseline.score);
      }),
      { numRuns: 300 },
    );
  });
  it("P2: the simulated score is never below the real one and never above 100", () => {
    fc.assert(
      fc.property(knobs, ticks, (k, t) => {
        const r = simulate(make(k), t);
        expect(r.simulated.score).toBeGreaterThanOrEqual(r.baseline.score);
        expect(r.simulated.score).toBeLessThanOrEqual(100);
        expect(r.delta).toBe(r.simulated.score - r.baseline.score);
      }),
      { numRuns: 300 },
    );
  });
  it("P3: the order of the ticks does not change the result", () => {
    fc.assert(
      fc.property(knobs, ticks, (k, t) => {
        const v = make(k);
        expect(simulate(v, [...t].reverse())).toEqual(simulate(v, t));
      }),
      { numRuns: 300 },
    );
  });
  it("P4: every part stays within its maximum and never drops", () => {
    fc.assert(
      fc.property(knobs, ticks, (k, t) => {
        for (const p of simulate(make(k), t).parts) {
          expect(p.after).toBeLessThanOrEqual(SCORE_MAX[p.key]);
          expect(p.after).toBeGreaterThanOrEqual(p.before);
          expect(p.max).toBe(SCORE_MAX[p.key]);
        }
      }),
      { numRuns: 300 },
    );
  });
  it("P5: the vital signs are not changed", () => {
    fc.assert(
      fc.property(knobs, ticks, (k, t) => {
        const v = make(k);
        const copy = structuredClone(v);
        simulate(v, t);
        expect(v).toEqual(copy);
      }),
      { numRuns: 100 },
    );
  });
  it("P6: test coverage never changes the result", () => {
    fc.assert(
      fc.property(knobs, ticks, (k, t) => {
        const v = make(k);
        const without = simulate(v, t.filter((x: ScenarioId) => x !== "test-coverage"));
        const withCoverage = simulate(v, [...t, "test-coverage"]);
        expect(withCoverage.simulated).toEqual(without.simulated);
        expect(ids(withCoverage)).toEqual(ids(without));
      }),
      { numRuns: 200 },
    );
  });
  it("coverage guard: the generator reaches a baseline that matches, a failing CI, and a real gain", () => {
    const sample = fc.sample(fc.tuple(knobs, ticks), 200);
    expect(sample.every(([k]) => baselineMatches(make(k)))).toBe(true);
    expect(sample.some(([k]) => k.ci === "failing")).toBe(true);
    expect(sample.some(([k, t]) => simulate(make(k), t).delta > 0)).toBe(true);
    expect(sample.some(([k, t]) => simulate(make(k), t).delta === 0)).toBe(true);
  });
});
