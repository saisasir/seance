import { describe, expect, it } from "vitest";
import { communityWith, fullRawPlan, item, makeCatalogue, rawPlan, reportFrom } from "../../test/planFixtures";
import { buildCatalogue, type Catalogue } from "./evidence";
import {
  checkPlan,
  citedIds,
  ITEM_TEXT_MAX,
  parsePlanText,
  planReportSchema,
  RAW_SECTION_ITEMS_MAX,
  ROADMAP_ITEMS_MAX,
  SCHEMA_VERSION,
  SECTION_ITEMS_MAX,
  type CheckedPlan,
  type RawPlan,
} from "./recoveryPlan";
import { vitalsFixture } from "../../test/fixtures";

const check = (raw: RawPlan, c: Catalogue = makeCatalogue()) => {
  const r = checkPlan(raw, c);
  if (!r.ok) throw new Error("fixture plan rejected");
  return r.value;
};

/** Every flat section, so one test body covers all of them. */
const FLAT = [
  ["rootCauses", (p: CheckedPlan) => p.rootCauses],
  ["currentState", (p: CheckedPlan) => p.currentState],
  ["migration", (p: CheckedPlan) => p.migration],
  ["testing", (p: CheckedPlan) => p.testing],
  ["deployment", (p: CheckedPlan) => p.deployment],
  ["roadmap.firstWeek", (p: CheckedPlan) => p.roadmap.firstWeek],
  ["roadmap.firstMonth", (p: CheckedPlan) => p.roadmap.firstMonth],
  ["roadmap.later", (p: CheckedPlan) => p.roadmap.later],
  ["decision.reasons", (p: CheckedPlan) => p.decision.reasons],
] as const;

/** Puts `items` into the named section of a full raw plan. */
function withSection(name: (typeof FLAT)[number][0], items: { text: string; evidence: string[] }[]): RawPlan {
  const base = fullRawPlan();
  switch (name) {
    case "rootCauses":
    case "migration":
    case "testing":
    case "deployment":
      return { ...base, [name]: items };
    case "currentState":
      return { ...base, currentState: items.map((i) => ({ ...i, state: "works" as const })) };
    case "roadmap.firstWeek":
      return { ...base, roadmap: { ...base.roadmap, firstWeek: items } };
    case "roadmap.firstMonth":
      return { ...base, roadmap: { ...base.roadmap, firstMonth: items } };
    case "roadmap.later":
      return { ...base, roadmap: { ...base.roadmap, later: items } };
    case "decision.reasons":
      return { ...base, decision: { verdict: "go", reasons: items } };
  }
}

const limitOf = (name: string) => (name.startsWith("roadmap") ? ROADMAP_ITEMS_MAX : name === "decision.reasons" ? 3 : SECTION_ITEMS_MAX);

describe("the raw plan schema", () => {
  const json = (o: unknown) => JSON.stringify(o);

  it("accepts the old four fields alone, reading the new sections as empty", () => {
    const r = parsePlanText(json(rawPlan()));
    expect(r.ok).toBe(true);
    const checked = check(rawPlan());
    for (const [, read] of FLAT) expect(read(checked.plan)).toEqual([]);
    expect(checked.plan.decision.verdict).toBeNull();
  });

  it("accepts a full plan, and a null decision", () => {
    expect(parsePlanText(json(fullRawPlan())).ok).toBe(true);
    expect(parsePlanText(json(fullRawPlan({ decision: null }))).ok).toBe(true);
  });

  it("rejects an unknown verdict, an unknown state, a missing state, and too long text", () => {
    expect(parsePlanText(json(fullRawPlan({ decision: { verdict: "revive" as never, reasons: [] } }))).ok).toBe(false);
    expect(parsePlanText(json(fullRawPlan({ currentState: [{ ...item(), state: "fine" as never }] }))).ok).toBe(false);
    expect(parsePlanText(json(fullRawPlan({ currentState: [item() as never] }))).ok).toBe(false);
    expect(parsePlanText(json(fullRawPlan({ migration: [item("x".repeat(401))] }))).ok).toBe(false);
  });

  it("rejects a section over the raw limit, and names the section in the error", () => {
    const tooMany = Array.from({ length: RAW_SECTION_ITEMS_MAX + 1 }, () => item());
    const r = parsePlanText(json(fullRawPlan({ testing: tooMany })));
    expect(!r.ok && r.error).toContain("testing");
  });

  it("allows an item with no evidence in the raw reply, so code can drop it instead of costing a retry", () => {
    expect(parsePlanText(json(fullRawPlan({ migration: [item("Nothing cited.", [])] }))).ok).toBe(true);
  });
});

describe("checkPlan on the new sections", () => {
  it("keeps valid items in every section, with their evidence", () => {
    const r = check(fullRawPlan());
    expect(r.removed).toBe(0);
    expect(r.capped).toBe(0);
    expect(r.plan.rootCauses.map((i) => i.evidence)).toEqual([["ACTIVITY"], ["BACKLOG", "ISSUES"]]);
    expect(r.plan.currentState.map((i) => i.state)).toEqual(["works", "broken"]);
    expect(r.plan.roadmap.firstWeek[0]?.evidence).toEqual(["PR-12"]);
    expect(r.plan.decision.verdict).toBe("go");
  });

  it.each(FLAT)("%s: removes unknown IDs, keeps an item that still has one real ID, drops one with none", (name, read) => {
    const r = check(withSection(name, [item("Real.", ["STATUS", "MADE-UP"]), item("Invented.", ["MADE-UP"]), item("Empty.", []), item("Case.", ["status"])]));
    expect(read(r.plan).map((i) => [i.text, i.evidence])).toEqual([["Real.", ["STATUS"]]]);
    expect(r.removed).toBe(3);
  });

  it.each(FLAT)("%s: P2, a section whose items are all invalid is left empty", (name, read) => {
    const r = check(withSection(name, [item("A.", ["NOPE"]), item("B.", ["ALSO-NOPE"])]));
    expect(read(r.plan)).toEqual([]);
  });

  it.each(FLAT)("%s: keeps at most its limit, in the AI's order, and counts what it cut", (name, read) => {
    const six = Array.from({ length: 6 }, (_, n) => item(`Item ${n}.`));
    const r = check(withSection(name, six));
    const limit = limitOf(name);
    expect(read(r.plan).map((i) => i.text)).toEqual(six.slice(0, limit).map((i) => i.text));
    expect(r.capped).toBe(6 - limit);
    expect(r.removed).toBe(0);
  });

  it("applies the limit after the checks, so an invalid item never takes the place of a valid one", () => {
    const items = [item("bad 1", ["X"]), item("bad 2", ["X"]), item("ok 1"), item("ok 2"), item("ok 3"), item("ok 4"), item("ok 5")];
    const r = check(withSection("testing", items));
    expect(r.plan.testing.map((i) => i.text)).toEqual(["ok 1", "ok 2", "ok 3", "ok 4"]);
    expect(r.removed).toBe(2);
    expect(r.capped).toBe(1);
  });

  it("allows at most 4 evidence IDs in an item, without duplicates", () => {
    const r = check(withSection("testing", [item("Many.", ["STATUS", "STATUS", "CI", "LICENSE", "SCORE", "ACTIVITY", "ISSUES"])]));
    expect(r.plan.testing[0]?.evidence).toEqual(["STATUS", "CI", "LICENSE", "SCORE"]);
  });

  it.each(FLAT)("%s: removes links and dates that are not in the evidence", (name, read) => {
    const date = [...makeCatalogue().dates][0];
    const r = check(withSection(name, [item(`See https://evil.example/x and evil.com/a. Died 2019-04-01, last commit ${date}.`)]));
    const text = read(r.plan)[0]?.text ?? "";
    expect(text).not.toMatch(/https?:\/\/|evil/);
    expect(text).toContain("[link removed]");
    expect(text).not.toContain("2019-04-01");
    expect(text).toContain(`last commit ${date}`);
  });

  it.each(FLAT)("%s: drops an item that mentions a pull request that is not in the evidence, and keeps a real one", (name, read) => {
    const r = check(withSection(name, [item("Merge #99 first."), item("Review PR-77 and PRs 12 and 98."), item("Start with #12."), item("Read pull request 12.")]));
    expect(read(r.plan).map((i) => i.text)).toEqual(["Start with #12.", "Read pull request 12."]);
    expect(r.removed).toBe(2);
  });

  it.each(FLAT)("%s: cuts a long text to the item limit without leaving a pull request stump", (name, read) => {
    const r = check(withSection(name, [item(`${"word ".repeat(70)}#12`)]));
    const text = read(r.plan)[0]?.text ?? "";
    expect(text.length).toBeLessThanOrEqual(ITEM_TEXT_MAX);
    expect(text.match(/#\d+/g) ?? []).toEqual(text.includes("#12") ? ["#12"] : []);
  });

  it("cleans the summary, the unknowns and the new sections the same way", () => {
    const r = check(fullRawPlan({ summary: "Visit https://evil.example now. Died 2018-02-03.", unknowns: ["Check www.x.org"] }));
    expect(JSON.stringify(r.plan)).not.toMatch(/https?:\/\/|www\./);
  });

  it("counts removed items from the old and the new sections together", () => {
    const r = check(
      fullRawPlan({
        risks: [{ risk: "x", evidence: ["NOPE"] }],
        testing: [item("x", ["NOPE"])],
        actions: [...rawPlan().actions, { ...rawPlan().actions[0]!, evidence: ["NOPE"] }],
      }),
    );
    expect(r.removed).toBe(3);
  });
});

describe("the decision", () => {
  const withDecision = (verdict: "go" | "fork" | "replace" | "do-not-revive", c: Catalogue, reasons = [item("Because of the status.")]) => check(fullRawPlan({ decision: { verdict, reasons } }), c);

  /** The recommendation comes from the real recommend(), through the real community report and catalogue. */
  const adoptFork = () => buildCatalogue({ vitals: { ...vitalsFixture(), status: "dead" }, community: communityWith("dead", 4), alternatives: [] });

  it("keeps a verdict the code allows, with its reasons, and copies the code's recommendation beside it", () => {
    const c = makeCatalogue();
    const r = withDecision("go", c);
    expect(r.plan.decision).toMatchObject({ verdict: "go", conflict: false, recommendation: { kind: c.recommendation?.kind } });
    expect(r.plan.decision.reasons).toHaveLength(1);
  });

  it("drops a verdict that contradicts an adopt-fork recommendation, and keeps the code's line", () => {
    const c = adoptFork();
    expect(c.recommendation?.kind).toBe("adopt-fork");
    expect(c.allowedVerdicts).toEqual(["fork"]);
    for (const verdict of ["go", "replace", "do-not-revive"] as const) {
      const d = withDecision(verdict, c).plan.decision;
      expect(d).toMatchObject({ verdict: null, reasons: [], conflict: true });
      expect(d.recommendation?.kind).toBe("adopt-fork");
    }
    expect(withDecision("fork", c).plan.decision).toMatchObject({ verdict: "fork", conflict: false });
  });

  it("allows only go for an alive project, whatever the AI says", () => {
    const c = makeCatalogue();
    expect(c.allowedVerdicts).toEqual(["go"]);
    expect(withDecision("do-not-revive", c).plan.decision.verdict).toBeNull();
    expect(withDecision("replace", c).plan.decision.conflict).toBe(true);
  });

  it("drops the verdict when no reason survives the checks, without calling it a conflict", () => {
    const d = withDecision("go", makeCatalogue(), [item("Invented.", ["NOPE"]), item("Bad PR #99.")]).plan.decision;
    expect(d).toMatchObject({ verdict: null, reasons: [], conflict: false });
  });

  it("has no verdict when the AI gave none, and no recommendation when the community section failed", () => {
    const c = makeCatalogue({ community: null });
    const d = check(fullRawPlan({ decision: null }), c).plan.decision;
    expect(d).toEqual({ verdict: null, reasons: [], recommendation: null, conflict: false });
  });

  it("still constrains by status when the community section failed", () => {
    const c = makeCatalogue({ community: null });
    expect(withDecision("fork", c).plan.decision.conflict).toBe(true);
    const dead = makeCatalogue({ community: null, vitals: { status: "dead" } });
    expect(withDecision("do-not-revive", dead).plan.decision.verdict).toBe("do-not-revive");
  });

  it("puts the code's recommendation in the evidence catalogue", () => {
    const c = adoptFork();
    const entry = c.entries.find((e) => e.id === "RECOMMENDATION");
    expect(entry?.value).toContain("Adopt a community fork");
    expect(makeCatalogue({ community: null }).entries.some((e) => e.id === "RECOMMENDATION")).toBe(false);
  });
});

describe("planReportSchema, version 2", () => {
  const report = () => reportFrom(makeCatalogue());

  it("accepts a checked plan, and carries the schema version", () => {
    expect(report().schemaVersion).toBe(SCHEMA_VERSION);
    expect(SCHEMA_VERSION).toBe(2);
    expect(planReportSchema.safeParse(report()).success).toBe(true);
  });

  it("P8: rejects a missing or old schema version", () => {
    const { schemaVersion: _v, ...without } = report();
    expect(planReportSchema.safeParse(without).success).toBe(false);
    expect(planReportSchema.safeParse({ ...report(), schemaVersion: 1 }).success).toBe(false);
  });

  it("P8: is strict at every level: an unknown field is rejected", () => {
    const r = report();
    expect(planReportSchema.safeParse({ ...r, extra: 1 }).success).toBe(false);
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, extra: 1 } }).success).toBe(false);
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, rootCauses: [{ ...r.plan.rootCauses[0], extra: 1 }] } }).success).toBe(false);
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, decision: { ...r.plan.decision, extra: 1 } } }).success).toBe(false);
  });

  it("rejects a report without the new fields", () => {
    const r = report();
    const { rootCauses: _a, ...planWithout } = r.plan;
    expect(planReportSchema.safeParse({ ...r, plan: planWithout }).success).toBe(false);
    const { capped: _c, ...without } = r;
    expect(planReportSchema.safeParse(without).success).toBe(false);
  });

  it("rejects evidence that is missing from the catalogue, in any new section", () => {
    const r = report();
    // Drop each ID that a new section cites, one at a time, unless an action or a risk cites it too.
    const fromOld = new Set([...r.plan.actions.flatMap((a) => a.evidence), ...r.plan.risks.flatMap((x) => x.evidence)]);
    const onlyNew = citedIds(r.plan).filter((id) => !fromOld.has(id));
    expect(onlyNew.length).toBeGreaterThan(0);
    for (const id of new Set(onlyNew)) {
      expect(planReportSchema.safeParse({ ...r, catalogue: r.catalogue.filter((e) => e.id !== id) }).success).toBe(false);
    }
  });

  it("rejects a verdict without a reason, a reason without a verdict, and a conflict that kept its verdict", () => {
    const r = report();
    const d = r.plan.decision;
    const swap = (decision: unknown) => planReportSchema.safeParse({ ...r, plan: { ...r.plan, decision } }).success;
    expect(swap({ ...d, reasons: [] })).toBe(false);
    expect(swap({ ...d, verdict: null })).toBe(false);
    expect(swap({ ...d, conflict: true })).toBe(false);
  });

  it("rejects a section over its limit or a text over 240 characters", () => {
    const r = report();
    const many = Array.from({ length: SECTION_ITEMS_MAX + 1 }, () => item());
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, testing: many } }).success).toBe(false);
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, testing: [item("x".repeat(ITEM_TEXT_MAX + 1))] } }).success).toBe(false);
    const roadmap = { ...r.plan.roadmap, later: Array.from({ length: ROADMAP_ITEMS_MAX + 1 }, () => item()) };
    expect(planReportSchema.safeParse({ ...r, plan: { ...r.plan, roadmap } }).success).toBe(false);
  });
});
