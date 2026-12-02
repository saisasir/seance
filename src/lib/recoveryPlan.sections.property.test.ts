import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { vitalsFixture } from "../../test/fixtures";
import { communityWith } from "../../test/planFixtures";
import { buildCatalogue, catalogueIds, type Catalogue } from "./evidence";
import { allowedVerdicts, VERDICTS } from "./planDecision";
import {
  checkedPlanSchema,
  checkPlan,
  citedIds,
  DECISION_REASONS_MAX,
  ITEM_TEXT_MAX,
  ROADMAP_ITEMS_MAX,
  ROADMAP_PHASES,
  SECTION_ITEMS_MAX,
  type CheckedPlan,
  type RawPlan,
} from "./recoveryPlan";

// Properties for .kiro/specs/recovery-plan-sections/design.md. They run the real checkPlan over generated plans in
// which every section holds a mix of valid items, invalid IDs, links, dates and pull request references.

const catalogueArb: fc.Arbitrary<Catalogue> = fc
  .tuple(fc.constantFrom("alive" as const, "dead" as const, "complete" as const), fc.constantFrom(0, 1, 4), fc.boolean())
  .map(([status, forkCommits, withCommunity]) =>
    buildCatalogue({
      vitals: { ...vitalsFixture(), status },
      community: withCommunity ? communityWith(status, forkCommits) : null,
      alternatives: [],
    }),
  );

const fragment = fc.oneof(
  { weight: 60, arbitrary: fc.constantFrom("fix", "the", "build", "CI", "tests", "update", "release", "of", "and") },
  { weight: 3, arbitrary: fc.constantFrom("https://evil.example/a", "http://x.y", "www.evil.org", "evil.com/x", "//evil.net/y", "mailto:a@b.io") },
  { weight: 3, arbitrary: fc.constantFrom("2019-04-01", "2026-06-05", "1999-12-31", "March 3, 2021", "2021/03/05") },
  { weight: 2, arbitrary: fc.constantFrom("#12", "PR-12") },
  { weight: 1, arbitrary: fc.integer({ min: 13, max: 60 }).map((n) => (n % 2 === 0 ? `#${n}` : `PR-${n}`)) },
);
const text = (max: number) =>
  fc
    .array(fragment, { minLength: 1, maxLength: 10 })
    .map((parts) => parts.join(" ").slice(0, max))
    .filter((s) => s.trim().length > 0);

const rawPlanFor = (ids: string[]): fc.Arbitrary<RawPlan> => {
  const evidenceId = fc.oneof(
    { weight: 4, arbitrary: fc.constantFrom(...ids) },
    { weight: 1, arbitrary: fc.constantFrom("MADE-UP", "pr-12", "CI ", "PR-9999", "FORK-evil/x", "") },
  );
  const rawItem = fc.record({ text: text(400), evidence: fc.array(evidenceId, { maxLength: 8 }) });
  const items = fc.array(rawItem, { maxLength: 6 });
  const action = (i: number) =>
    fc.record({
      title: fc.constant(`T${i} ok`),
      area: fc.constantFrom("testing" as const, "community" as const),
      priority: fc.constantFrom("high" as const, "medium" as const, "low" as const),
      why: text(300),
      steps: fc.array(text(200), { minLength: 1, maxLength: 2 }),
      evidence: fc.constant(["STATUS"]),
    });
  return fc.record({
    summary: text(500),
    actions: fc.tuple(action(0), action(1), action(2)),
    risks: fc.array(fc.record({ risk: text(200), evidence: fc.array(evidenceId, { minLength: 1, maxLength: 6 }) }), { maxLength: 5 }),
    unknowns: fc.array(text(200), { maxLength: 5 }),
    rootCauses: items,
    currentState: fc.array(fc.record({ text: text(400), evidence: fc.array(evidenceId, { maxLength: 8 }), state: fc.constantFrom("works" as const, "broken" as const) }), { maxLength: 6 }),
    migration: items,
    testing: items,
    deployment: items,
    roadmap: fc.record({ firstWeek: items, firstMonth: items, later: items }),
    decision: fc.option(fc.record({ verdict: fc.constantFrom(...VERDICTS), reasons: items }), { nil: null }),
  }) as unknown as fc.Arbitrary<RawPlan>;
};

const scenario = catalogueArb.chain((c) => rawPlanFor([...catalogueIds(c)]).map((raw) => ({ c, raw })));

/** Every text of the checked plan, sections included. */
const sectionTexts = (p: CheckedPlan): string[] => [
  p.summary,
  ...p.actions.flatMap((a) => [a.title, a.why, ...a.steps]),
  ...p.risks.map((r) => r.risk),
  ...p.unknowns,
  ...[...p.rootCauses, ...p.currentState, ...p.migration, ...p.testing, ...p.deployment, ...p.decision.reasons].map((i) => i.text),
  ...ROADMAP_PHASES.flatMap((ph) => p.roadmap[ph].map((i) => i.text)),
];

describe("recovery plan sections: properties", () => {
  // The same guard as the first spec: if the generator drifts so that nearly everything is rejected, the properties
  // below would check nothing.
  it("coverage guard: sections are kept and removed, the decision is kept and dropped, and most plans survive", () => {
    const samples = fc.sample(scenario, { numRuns: 300, seed: 42 });
    const ok = samples.flatMap(({ c, raw }) => {
      const r = checkPlan(raw, c);
      return r.ok ? [r.value] : [];
    });
    expect(ok.length / samples.length).toBeGreaterThan(0.9);
    expect(ok.some((r) => r.removed > 0)).toBe(true);
    expect(ok.some((r) => r.capped > 0)).toBe(true);
    expect(ok.some((r) => r.plan.rootCauses.length > 0)).toBe(true);
    expect(ok.some((r) => r.plan.roadmap.firstWeek.length > 0)).toBe(true);
    expect(ok.some((r) => r.plan.decision.verdict !== null)).toBe(true);
    expect(ok.some((r) => r.plan.decision.conflict)).toBe(true);
  });

  it("P1: unknown evidence IDs never survive in any section, and the whole report schema agrees", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const known = catalogueIds(c);
        for (const id of citedIds(r.value.plan)) expect(known.has(id)).toBe(true);
        expect(checkedPlanSchema.safeParse(r.value.plan).success).toBe(true);
      }),
    );
  });

  it("P2: a section whose items all cite unknown IDs is empty after the check", () => {
    fc.assert(
      fc.property(scenario, fc.constantFrom("rootCauses", "migration", "testing", "deployment", "currentState", "firstWeek", "firstMonth", "later", "reasons"), ({ c, raw }, name) => {
        const bad = [{ text: "Invented fact.", evidence: ["MADE-UP", "PR-9999"] }, { text: "Another.", evidence: [] }];
        const broken: RawPlan = { ...raw };
        if (name === "currentState") broken.currentState = bad.map((i) => ({ ...i, state: "works" as const }));
        else if (name === "reasons") broken.decision = { verdict: "go", reasons: bad };
        else if (name === "firstWeek" || name === "firstMonth" || name === "later") broken.roadmap = { ...raw.roadmap, [name]: bad };
        else broken[name] = bad;
        const r = checkPlan(broken, c);
        if (!r.ok) return;
        const p = r.value.plan;
        const section = name === "currentState" ? p.currentState : name === "reasons" ? p.decision.reasons : name === "firstWeek" || name === "firstMonth" || name === "later" ? p.roadmap[name] : p[name];
        expect(section).toEqual([]);
        if (name === "reasons") expect(p.decision.verdict).toBeNull();
      }),
    );
  });

  it("P3: no text in any section holds a link, a date outside the evidence, or an unknown pull request", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        for (const t of sectionTexts(r.value.plan)) {
          expect(t).not.toMatch(/https?:\/\/|www\.|evil\.com|\/\/evil|mailto:/i);
          for (const d of t.match(/\d{4}-\d{2}-\d{2}/g) ?? []) expect(c.dates.has(d)).toBe(true);
          expect(t).not.toMatch(/March 3, 2021|2021\/03\/05/);
          for (const m of t.matchAll(/(?:#|\bPR-)(\d+)/gi)) expect(c.pullNumbers.has(Number(m[1]))).toBe(true);
        }
      }),
    );
  });

  it("P4: every section stays within its limit and every text within 240 characters", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const p = r.value.plan;
        for (const s of [p.rootCauses, p.currentState, p.migration, p.testing, p.deployment]) expect(s.length).toBeLessThanOrEqual(SECTION_ITEMS_MAX);
        for (const ph of ROADMAP_PHASES) expect(p.roadmap[ph].length).toBeLessThanOrEqual(ROADMAP_ITEMS_MAX);
        expect(p.decision.reasons.length).toBeLessThanOrEqual(DECISION_REASONS_MAX);
        for (const i of [...p.rootCauses, ...p.currentState, ...p.migration, ...p.testing, ...p.deployment, ...p.decision.reasons, ...ROADMAP_PHASES.flatMap((ph) => p.roadmap[ph])]) {
          expect(i.text.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
          expect(i.evidence.length).toBeGreaterThanOrEqual(1);
          expect(i.evidence.length).toBeLessThanOrEqual(4);
        }
      }),
    );
  });

  it("P4: removed and capped account for every raw item of the new sections", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const p = r.value.plan;
        const rawCount =
          raw.actions.length + raw.risks.length +
          (raw.rootCauses?.length ?? 0) + (raw.currentState?.length ?? 0) + (raw.migration?.length ?? 0) + (raw.testing?.length ?? 0) + (raw.deployment?.length ?? 0) +
          ROADMAP_PHASES.reduce((n, ph) => n + (raw.roadmap?.[ph]?.length ?? 0), 0);
        const keptCount =
          p.actions.length + p.risks.length + p.rootCauses.length + p.currentState.length + p.migration.length + p.testing.length + p.deployment.length +
          ROADMAP_PHASES.reduce((n, ph) => n + p.roadmap[ph].length, 0);
        // Decision reasons are only looked at when the verdict is allowed. A dropped decision costs no removed count.
        const decisionChecked = raw.decision && c.allowedVerdicts.includes(raw.decision.verdict);
        const reasonsRaw = decisionChecked ? (raw.decision?.reasons.length ?? 0) : 0;
        expect(r.value.removed + r.value.capped + keptCount + p.decision.reasons.length).toBe(rawCount + reasonsRaw);
      }),
    );
  });

  it("P5: a kept verdict is always one the code allows, and the code's recommendation is always copied", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const d = r.value.plan.decision;
        if (d.verdict !== null) {
          expect(c.allowedVerdicts).toContain(d.verdict);
          expect(d.reasons.length).toBeGreaterThan(0);
          expect(d.conflict).toBe(false);
        } else {
          expect(d.reasons).toEqual([]);
        }
        expect(d.recommendation).toEqual(c.recommendation);
        // The AI's verdict is dropped as a conflict exactly when it is not allowed.
        if (raw.decision) expect(d.conflict).toBe(!c.allowedVerdicts.includes(raw.decision.verdict));
      }),
    );
  });

  it("P5: whatever the AI says, adopt-fork gives only fork and an alive project only go", () => {
    fc.assert(
      fc.property(fc.constantFrom(...VERDICTS), fc.constantFrom("alive" as const, "dead" as const), (verdict, status) => {
        const c = buildCatalogue({ vitals: { ...vitalsFixture(), status }, community: communityWith(status, 4), alternatives: [] });
        const raw = { summary: "s", actions: [1, 2, 3].map((n) => ({ title: `t${n}`, area: "testing" as const, priority: "low" as const, why: "w", steps: ["s"], evidence: ["STATUS"] })), risks: [], unknowns: [], decision: { verdict, reasons: [{ text: "Because.", evidence: ["STATUS"] }] } };
        const r = checkPlan(raw, c);
        if (!r.ok) throw new Error("rejected");
        const expected = status === "alive" ? "go" : "fork";
        expect(r.value.plan.decision.verdict).toBe(verdict === expected ? expected : null);
        expect(allowedVerdicts(status, c.recommendation?.kind ?? null)).toEqual([expected]);
      }),
    );
  });
});
