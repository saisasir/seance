import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { daysAgo, NOW, vitalsFixture } from "../../test/fixtures";
import { buildCommunityFixes, type CommunityReport } from "./communityFixes";
import { buildCatalogue, catalogueIds, evidenceEntrySchema, type Catalogue } from "./evidence";
import { README_SIGNALS } from "./readmeSignal";
import {
  AREAS,
  checkedPlanSchema,
  checkPlan,
  PRIORITIES,
  rawPlanSchema,
  type RawPlan,
} from "./recoveryPlan";
import type { VitalSigns } from "./schemas";

// Properties P1-P8 from .kiro/specs/recovery-architect/design.md.

const community = (): CommunityReport =>
  buildCommunityFixes(
    { owner: "acme", repo: "widget", status: "dead", activeForks: [], metadata: { defaultBranch: "main" } },
    {
      pulls: [{ number: 12, title: "Fix memory leak", user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) }],
      pullFiles: [{ number: 12, files: [{ filename: "src/a.js", additions: 4, deletions: 1 }] }],
      forks: [],
    },
    NOW,
  );

const overrides: fc.Arbitrary<Partial<VitalSigns>> = fc.record({
  archived: fc.boolean(),
  ciStatus: fc.constantFrom("passing" as const, "failing" as const, "unknown" as const),
  readmeSignal: fc.constantFrom(...README_SIGNALS),
  percentUnansweredIssues: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
  issueCloseRate: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
  daysSinceLastActivity: fc.option(fc.nat(5000), { nil: null }),
});

const catalogueArb: fc.Arbitrary<Catalogue> = fc
  .tuple(overrides, fc.boolean(), fc.boolean())
  .map(([o, withCommunity, withAlt]) =>
    buildCatalogue({
      vitals: { ...vitalsFixture(), ...o },
      community: withCommunity ? community() : null,
      alternatives: withAlt ? [{ name: "vitest", oneLiner: "A test runner.", verified: true, url: "https://github.com/vitest-dev/vitest" }] : [],
    }),
  );

/**
 * Mostly plain words, with a few links, dates and pull request references. Pull request 12 is in the catalogue, so
 * "#12" is real and every other number is invented. Bad references are rare on purpose: if every text held one, every
 * plan would be rejected and the properties below would check nothing (see the coverage guard).
 */
const fragment = fc.oneof(
  { weight: 60, arbitrary: fc.constantFrom("fix", "the", "build", "CI", "tests", "update", "release", "of", "and") },
  { weight: 3, arbitrary: fc.constantFrom("https://evil.example/a", "http://x.y", "www.evil.org", "HTTPS://UP.CASE", "see www.a.b/c") },
  { weight: 3, arbitrary: fc.constantFrom("2019-04-01", "2026-06-05", "1999-12-31", "x2019-04-01", "12019-04-01") },
  { weight: 3, arbitrary: fc.constantFrom("#12", "PR-12") },
  {
    weight: 1,
    arbitrary: fc.oneof(
      fc.integer({ min: 13, max: 60 }).map((n) => (n % 2 === 0 ? `#${n}` : `PR-${n}`)),
      fc.constant("PR-12345678901234"),
    ),
  },
);
const text = (max: number) =>
  fc
    .array(fragment, { minLength: 1, maxLength: 8 })
    .map((parts) => parts.join(" ").slice(0, max))
    .filter((s) => s.trim().length > 0);

const rawPlanFor = (ids: string[]): fc.Arbitrary<RawPlan> => {
  const evidenceId = fc.oneof(
    { weight: 4, arbitrary: fc.constantFrom(...ids) },
    { weight: 1, arbitrary: fc.constantFrom("MADE-UP", "pr-12", "CI ", "PR-9999", "FORK-evil/x") },
  );
  const action = (i: number) =>
    fc.record({
      title: text(90).map((t) => `T${i} ${t}`.slice(0, 100)),
      area: fc.constantFrom(...AREAS),
      priority: fc.constantFrom(...PRIORITIES),
      why: text(300),
      steps: fc.array(text(200), { minLength: 1, maxLength: 4 }),
      evidence: fc.array(evidenceId, { minLength: 1, maxLength: 8 }),
    });
  return fc.integer({ min: 3, max: 8 }).chain((n) =>
    fc.record({
      summary: text(500),
      actions: fc.tuple(...Array.from({ length: n }, (_, i) => action(i))).map((a) => a as RawPlan["actions"]),
      risks: fc.array(fc.record({ risk: text(200), evidence: fc.array(evidenceId, { minLength: 1, maxLength: 6 }) }), { maxLength: 5 }),
      unknowns: fc.array(text(200), { maxLength: 5 }),
    }),
  );
};

const scenario = catalogueArb.chain((c) => rawPlanFor([...catalogueIds(c)]).map((raw) => ({ c, raw })));

const allText = (p: { summary: string; actions: { title: string; why: string; steps: string[] }[]; risks: { risk: string }[]; unknowns: string[] }) => [
  p.summary,
  ...p.actions.flatMap((a) => [a.title, a.why, ...a.steps]),
  ...p.risks.map((r) => r.risk),
  ...p.unknowns,
];

describe("recovery plan properties", () => {
  it("generates raw plans the schema accepts", () => {
    fc.assert(
      fc.property(scenario, ({ raw }) => {
        expect(rawPlanSchema.safeParse(raw).success).toBe(true);
      }),
    );
  });

  // Found by the deliberate-bug check: the first generator made nearly every plan fail, so the properties returned
  // early and caught nothing. This guard fails if the generator drifts back to that.
  it("coverage guard: most generated plans survive the checks, and the checks both keep and remove things", () => {
    const samples = fc.sample(scenario, { numRuns: 300, seed: 42 });
    const results = samples.map(({ c, raw }) => checkPlan(raw, c));
    const kept = results.filter((r) => r.ok);
    expect(kept.length / samples.length).toBeGreaterThan(0.7);
    expect(kept.some((r) => r.ok && r.value.removed > 0)).toBe(true);
    expect(kept.some((r) => r.ok && r.value.removed === 0)).toBe(true);
    expect(kept.some((r) => r.ok && r.value.lowered > 0)).toBe(true);
    expect(kept.some((r) => r.ok && r.value.plan.actions.some((a) => a.priority === "critical"))).toBe(true);
  });

  it("P1: every cited ID is in the catalogue", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const known = catalogueIds(c);
        for (const id of [...r.value.plan.actions.flatMap((a) => a.evidence), ...r.value.plan.risks.flatMap((x) => x.evidence)]) {
          expect(known.has(id)).toBe(true);
        }
      }),
    );
  });

  it("P2: no checked text contains a web address", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        for (const t of allText(r.value.plan)) expect(t).not.toMatch(/https?:\/\/|www\./i);
      }),
    );
  });

  it("P3: every date in checked text is in the catalogue", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        for (const t of allText(r.value.plan)) {
          for (const d of t.match(/\d{4}-\d{2}-\d{2}/g) ?? []) expect(c.dates.has(d)).toBe(true);
        }
      }),
    );
  });

  it("P4: no checked text mentions a pull request that is not in the catalogue", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        for (const t of allText(r.value.plan)) {
          for (const m of t.matchAll(/(?:#|\bPR-)(\d+)/gi)) expect(c.pullNumbers.has(Number(m[1]))).toBe(true);
        }
      }),
    );
  });

  it("P5: a critical action cites blocking evidence", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        for (const a of r.value.plan.actions) {
          if (a.priority === "critical") expect(a.evidence.some((id) => c.blocking.has(id))).toBe(true);
        }
      }),
    );
  });

  it("P6: actions come in priority order, keep the AI's order inside a priority, and are a subset of the raw ones", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) return;
        const rank = (p: (typeof PRIORITIES)[number]) => PRIORITIES.indexOf(p);
        const index = (title: string) => Number(/^T(\d+) /.exec(title)?.[1]);
        const out = r.value.plan.actions;
        for (let i = 1; i < out.length; i++) {
          const a = out[i - 1]!;
          const b = out[i]!;
          expect(rank(a.priority)).toBeLessThanOrEqual(rank(b.priority));
          if (a.priority === b.priority) expect(index(a.title)).toBeLessThan(index(b.title));
        }
        for (const a of out) expect(index(a.title)).toBeGreaterThanOrEqual(0);
        expect(new Set(out.map((a) => index(a.title))).size).toBe(out.length);
      }),
    );
  });

  it("P7: the catalogue is honest: unique IDs, GitHub links only, values written by code, unknown stays unknown", () => {
    fc.assert(
      fc.property(overrides, fc.boolean(), (o, withCommunity) => {
        const c = buildCatalogue({ vitals: { ...vitalsFixture(), ...o }, community: withCommunity ? community() : null, alternatives: [] });
        const ids = c.entries.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const e of c.entries) {
          expect(evidenceEntrySchema.safeParse(e).success).toBe(true);
          expect(e.value.trim().length).toBeGreaterThan(0);
        }
        const value = (id: string) => c.entries.find((e) => e.id === id)?.value ?? "";
        if (o.percentUnansweredIssues === null) expect(value("ISSUES")).toContain("no reply: unknown");
        if (o.issueCloseRate === null) expect(value("ISSUES")).toContain("closed: unknown");
        if (o.daysSinceLastActivity === null) expect(value("ACTIVITY")).toBe("Freshest activity: unknown.");
        expect(c.entries.some((e) => e.id === "ARCHIVED")).toBe(o.archived === true);
      }),
    );
  });

  it("P8: a checked plan is within its bounds, or the check says no action was valid", () => {
    fc.assert(
      fc.property(scenario, ({ c, raw }) => {
        const r = checkPlan(raw, c);
        if (!r.ok) {
          expect(r.error).toBe("NO_VALID_ACTIONS");
          const known = catalogueIds(c);
          // It only fails when every action lost all its evidence or cited a missing pull request.
          expect(raw.actions.every((a) => a.evidence.every((id) => !known.has(id)) || /(?:#|\bPR-)\d+/i.test(JSON.stringify(a)))).toBe(true);
          return;
        }
        expect(checkedPlanSchema.safeParse(r.value.plan).success).toBe(true);
        expect(r.value.plan.actions.length).toBeGreaterThanOrEqual(1);
        expect(r.value.plan.actions.length).toBeLessThanOrEqual(8);
        expect(r.value.removed + r.value.plan.actions.length + r.value.plan.risks.length).toBe(raw.actions.length + raw.risks.length);
      }),
    );
  });
});
