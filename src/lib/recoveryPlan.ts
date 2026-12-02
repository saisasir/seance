import { z } from "zod";
import { RECOMMENDATIONS } from "./communityFixes";
import { evidenceEntrySchema, type Catalogue } from "./evidence";
import { VERDICTS } from "./planDecision";
import { err, ok, type Result } from "./result";
import { repoFullName } from "./schemas";
import { neutralizeDates, PULL_REF, stripLinks } from "./textSafety";

// The recovery plan: the AI writes it, code checks it. See .kiro/specs/recovery-architect and
// .kiro/specs/recovery-plan-sections. The AI may cite evidence IDs from the catalogue and nothing else.
// Whatever code cannot match is removed, in every section.

export const SCHEMA_VERSION = 2 as const;

export const PRIORITIES = ["critical", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const AREAS = ["dependencies", "security", "community", "testing", "deployment", "maintenance", "architecture"] as const;
export type Area = (typeof AREAS)[number];

export const SUMMARY_MAX = 500;
export const TITLE_MAX = 100;
export const WHY_MAX = 300;
export const STEP_MAX = 200;
export const RISK_MAX = 200;
export const UNKNOWN_MAX = 200;
export const ACTIONS_MAX = 8;
export const ACTION_EVIDENCE_MAX = 4;
export const RISK_EVIDENCE_MAX = 3;

/** A checked item is one short sentence. The AI may send up to RAW_TEXT_MAX; code cuts it to ITEM_TEXT_MAX. */
export const ITEM_TEXT_MAX = 240;
export const RAW_TEXT_MAX = 400;
export const ITEM_EVIDENCE_MAX = 4;
export const RAW_EVIDENCE_MAX = 8;
/** Items kept per section after the checks. The roadmap keeps fewer per phase, and the decision keeps fewer reasons. */
export const SECTION_ITEMS_MAX = 4;
export const ROADMAP_ITEMS_MAX = 3;
export const DECISION_REASONS_MAX = 3;
/** Items the AI may send per section. A few extra are allowed, because some will be removed by the checks. */
export const RAW_SECTION_ITEMS_MAX = 6;
export const RECOMMENDATION_TITLE_MAX = 200;
export const RECOMMENDATION_DETAIL_MAX = 600;

/** Shown, and exported, in place of a section that has no valid item. */
export const NOT_ENOUGH_EVIDENCE = "Not enough evidence was collected for this section.";

/** The five sections that are a plain list of items. */
export const ITEM_SECTIONS = ["rootCauses", "migration", "testing", "deployment"] as const;
export type ItemSection = (typeof ITEM_SECTIONS)[number];
export const ROADMAP_PHASES = ["firstWeek", "firstMonth", "later"] as const;
export type RoadmapPhase = (typeof ROADMAP_PHASES)[number];
export const CURRENT_STATES = ["works", "broken"] as const;

const id = z.string().min(1).max(220);

// ---- What the AI may return ----

const rawItem = z.object({ text: z.string().min(1).max(RAW_TEXT_MAX), evidence: z.array(id).max(RAW_EVIDENCE_MAX) });
const rawItems = z.array(rawItem).max(RAW_SECTION_ITEMS_MAX).optional();

/**
 * What the AI may return. Evidence lists allow a few extra IDs here, because some will be removed by the checks and
 * a retry costs an AI call. The checked plan keeps at most 4 (actions, items) and 3 (risks). The new sections may be
 * missing: a missing section is read as empty, and the UI says so.
 */
export const rawPlanSchema = z.object({
  summary: z.string().min(1).max(SUMMARY_MAX),
  actions: z
    .array(
      z.object({
        title: z.string().min(1).max(TITLE_MAX),
        area: z.enum(AREAS),
        priority: z.enum(PRIORITIES),
        why: z.string().min(1).max(WHY_MAX),
        steps: z.array(z.string().min(1).max(STEP_MAX)).min(1).max(4),
        evidence: z.array(id).min(1).max(8),
      }),
    )
    .min(3)
    .max(ACTIONS_MAX),
  risks: z
    .array(z.object({ risk: z.string().min(1).max(RISK_MAX), evidence: z.array(id).min(1).max(6) }))
    .max(5),
  unknowns: z.array(z.string().min(1).max(UNKNOWN_MAX)).max(5),
  rootCauses: rawItems,
  currentState: z
    .array(z.object({ text: z.string().min(1).max(RAW_TEXT_MAX), evidence: z.array(id).max(RAW_EVIDENCE_MAX), state: z.enum(CURRENT_STATES) }))
    .max(RAW_SECTION_ITEMS_MAX)
    .optional(),
  migration: rawItems,
  testing: rawItems,
  deployment: rawItems,
  roadmap: z.object({ firstWeek: rawItems, firstMonth: rawItems, later: rawItems }).optional(),
  decision: z.object({ verdict: z.enum(VERDICTS), reasons: z.array(rawItem).max(RAW_SECTION_ITEMS_MAX) }).nullish(),
});
/** The input type: the new sections are optional, so older fixtures and replies without them are still valid. */
export type RawPlan = z.input<typeof rawPlanSchema>;

// ---- The checked plan ----

const checkedItem = z.strictObject({ text: z.string().min(1).max(ITEM_TEXT_MAX), evidence: z.array(id).min(1).max(ITEM_EVIDENCE_MAX) });
const checkedItems = (max: number) => z.array(checkedItem).max(max);

export const checkedPlanSchema = z.strictObject({
  summary: z.string().min(1).max(SUMMARY_MAX),
  actions: z
    .array(
      z.strictObject({
        title: z.string().min(1).max(TITLE_MAX),
        area: z.enum(AREAS),
        priority: z.enum(PRIORITIES),
        why: z.string().min(1).max(WHY_MAX),
        steps: z.array(z.string().min(1).max(STEP_MAX)).min(1).max(4),
        evidence: z.array(id).min(1).max(ACTION_EVIDENCE_MAX),
      }),
    )
    .min(1)
    .max(ACTIONS_MAX),
  risks: z.array(z.strictObject({ risk: z.string().min(1).max(RISK_MAX), evidence: z.array(id).min(1).max(RISK_EVIDENCE_MAX) })).max(5),
  unknowns: z.array(z.string().min(1).max(UNKNOWN_MAX)).max(5),
  rootCauses: checkedItems(SECTION_ITEMS_MAX),
  currentState: z
    .array(z.strictObject({ text: z.string().min(1).max(ITEM_TEXT_MAX), evidence: z.array(id).min(1).max(ITEM_EVIDENCE_MAX), state: z.enum(CURRENT_STATES) }))
    .max(SECTION_ITEMS_MAX),
  migration: checkedItems(SECTION_ITEMS_MAX),
  testing: checkedItems(SECTION_ITEMS_MAX),
  deployment: checkedItems(SECTION_ITEMS_MAX),
  roadmap: z.strictObject({ firstWeek: checkedItems(ROADMAP_ITEMS_MAX), firstMonth: checkedItems(ROADMAP_ITEMS_MAX), later: checkedItems(ROADMAP_ITEMS_MAX) }),
  decision: z.strictObject({
    /** The AI's verdict. Null when the AI gave none, when code dropped it, or when no reason survived the checks. */
    verdict: z.enum(VERDICTS).nullable(),
    reasons: checkedItems(DECISION_REASONS_MAX),
    /** Written by code from the community report. Null when the community section failed. */
    recommendation: z
      .strictObject({ kind: z.enum(RECOMMENDATIONS), title: z.string().min(1).max(RECOMMENDATION_TITLE_MAX), detail: z.string().min(1).max(RECOMMENDATION_DETAIL_MAX) })
      .nullable(),
    /** True when the AI's verdict contradicted the code's recommendation or the status, and was dropped. */
    conflict: z.boolean(),
  }),
});
export type CheckedPlan = z.infer<typeof checkedPlanSchema>;
export type PlanItem = z.infer<typeof checkedItem>;

/** Every evidence ID the checked plan cites, in every section. */
export function citedIds(plan: CheckedPlan): string[] {
  return [
    ...plan.actions.flatMap((a) => a.evidence),
    ...plan.risks.flatMap((r) => r.evidence),
    ...[...plan.rootCauses, ...plan.currentState, ...plan.migration, ...plan.testing, ...plan.deployment].flatMap((i) => i.evidence),
    ...ROADMAP_PHASES.flatMap((p) => plan.roadmap[p].flatMap((i) => i.evidence)),
    ...plan.decision.reasons.flatMap((i) => i.evidence),
  ];
}

/** The report the plan route returns. The catalogue is included so the UI can show what each ID points to. */
export const planReportSchema = z
  .strictObject({
    /** Version 2 added the sections. A download of version 1 has no `schemaVersion` and is rejected. */
    schemaVersion: z.literal(SCHEMA_VERSION),
    owner: z.string(),
    repo: z.string(),
    fullName: repoFullName,
    generatedAt: z.iso.datetime({ offset: true }),
    plan: checkedPlanSchema,
    catalogue: z.array(evidenceEntrySchema).min(1).max(60),
    /** Items the checks removed (unknown evidence, invented pull requests), so the reader knows some AI output was discarded. */
    removed: z.number().int().nonnegative(),
    /** Critical priorities lowered to high because no blocking evidence was cited. */
    lowered: z.number().int().nonnegative(),
    /** Valid items cut because a section was over its limit. */
    capped: z.number().int().nonnegative(),
  })
  .superRefine((report, ctx) => {
    const known = new Set(report.catalogue.map((e) => e.id));
    for (const c of citedIds(report.plan)) {
      if (!known.has(c)) ctx.addIssue({ code: "custom", message: `evidence ${c} is not in the catalogue`, path: ["plan"] });
    }
    const d = report.plan.decision;
    if ((d.verdict === null) !== (d.reasons.length === 0)) {
      ctx.addIssue({ code: "custom", message: "a verdict needs at least one reason, and reasons need a verdict", path: ["plan", "decision"] });
    }
    if (d.conflict && d.verdict !== null) {
      ctx.addIssue({ code: "custom", message: "a dropped verdict cannot be kept", path: ["plan", "decision"] });
    }
  });
export type PlanReport = z.infer<typeof planReportSchema>;

// ---- Reading the AI's reply ----

/** Strips a Markdown code fence, parses the JSON, and validates the shape. The error text says what to fix. */
export function parsePlanText(text: string): Result<RawPlan, string> {
  let body = text.trim();
  if (body.startsWith("```")) {
    const newline = body.indexOf("\n");
    body = newline === -1 ? "" : body.slice(newline + 1);
  }
  if (body.endsWith("```")) body = body.slice(0, -3);
  body = body.trim();

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    return err("The reply was not valid JSON. Reply with only the JSON object.");
  }
  const parsed = rawPlanSchema.safeParse(json);
  if (!parsed.success) {
    const problems = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return err(`The JSON did not match the required shape. Problems: ${problems.join("; ")}.`);
  }
  return ok(parsed.data);
}

// ---- Checking it against the evidence ----

export type PlanCheckError = "NO_VALID_ACTIONS";
export type CheckResult = { plan: CheckedPlan; removed: number; lowered: number; capped: number };

/** Shortens to `n` characters, at a space when there is one in the second half, and adds an ellipsis. */
function cut(s: string, n: number): string {
  if (s.length <= n) return s;
  const hard = s.slice(0, n - 1);
  const space = hard.lastIndexOf(" ");
  return `${space > n / 2 ? hard.slice(0, space) : hard}…`;
}

/**
 * Links (web addresses, other URL schemes, bare host names) become "[link removed]", dates that are not in the
 * catalogue become "unknown", and references to pull requests that are not in the catalogue are replaced and
 * reported, so the caller can drop the item. The rules live in textSafety.ts, shared with the Markdown export.
 */
function clean(text: string, c: Catalogue, max: number): { text: string; badPull: boolean } {
  let badPull = false;
  // A reference may name several pull requests ("PRs 12, 13 and 14"). It is kept only if every one is in the catalogue.
  const allKnown = (list: string) => (list.match(/\d+/g) ?? []).every((n) => c.pullNumbers.has(Number(n)));
  const replaced = neutralizeDates(stripLinks(text), c.dates).replace(PULL_REF, (m, list: string) => {
    if (allKnown(list)) return m;
    badPull = true;
    return "[unknown pull request]";
  });
  // A cut can split a valid reference such as "#12" into "#1", which is not in the catalogue. Remove any such stump.
  const safe = cut(replaced, max).replace(PULL_REF, (m, list: string) => (allKnown(list) ? m : ""));
  return { text: safe.trim() === "" ? "unknown" : safe, badPull };
}

/** IDs that are in the catalogue, once each, in the AI's order. Matching is exact. */
function validIds(ids: readonly string[], known: ReadonlySet<string>, max: number): string[] {
  return [...new Set(ids)].filter((x) => known.has(x)).slice(0, max);
}

type RawItem = { text: string; evidence: string[] };
type Tally = { removed: number; capped: number };

/**
 * One section of items. An item is dropped when none of its IDs is in the catalogue or its text mentions a pull
 * request that is not. The rest are cut to the section's limit, in the AI's order. Filtering comes first, so the
 * limit never removes a valid item in favour of an invalid one.
 */
function checkItems<T extends RawItem>(items: readonly T[] | undefined, c: Catalogue, known: ReadonlySet<string>, limit: number, tally: Tally): (T & RawItem)[] {
  const kept: (T & RawItem)[] = [];
  for (const item of items ?? []) {
    const evidence = validIds(item.evidence, known, ITEM_EVIDENCE_MAX);
    const text = clean(item.text, c, ITEM_TEXT_MAX);
    if (evidence.length === 0 || text.badPull) {
      tally.removed += 1;
      continue;
    }
    kept.push({ ...item, text: text.text, evidence });
  }
  tally.capped += Math.max(0, kept.length - limit);
  return kept.slice(0, limit);
}

/**
 * The AI's verdict is kept only when it is one the status and the code's recommendation allow, and at least one
 * reason survives the checks. Otherwise it is dropped and the code's recommendation stands alone.
 */
function checkDecision(raw: RawPlan["decision"], c: Catalogue, known: ReadonlySet<string>, tally: Tally): CheckedPlan["decision"] {
  const base = { verdict: null, reasons: [], recommendation: c.recommendation, conflict: false } satisfies CheckedPlan["decision"];
  if (!raw) return base;
  if (!c.allowedVerdicts.includes(raw.verdict)) return { ...base, conflict: true };
  const reasons = checkItems(raw.reasons, c, known, DECISION_REASONS_MAX, tally);
  if (reasons.length === 0) return base;
  return { ...base, verdict: raw.verdict, reasons };
}

const rank = (p: Priority) => PRIORITIES.indexOf(p);

/**
 * Removes what the evidence does not support: unknown IDs, invented pull requests, links, and dates. Lowers a
 * critical priority that cites no blocking evidence. Orders actions critical first. Cuts every section to its limit.
 * Fails when no action is left.
 */
export function checkPlan(raw: RawPlan, c: Catalogue): Result<CheckResult, PlanCheckError> {
  const known = new Set(c.entries.map((e) => e.id));
  const tally: Tally = { removed: 0, capped: 0 };
  let lowered = 0;

  const actions: (CheckedPlan["actions"][number] & { index: number })[] = [];
  raw.actions.forEach((a, index) => {
    const evidence = validIds(a.evidence, known, ACTION_EVIDENCE_MAX);
    const title = clean(a.title, c, TITLE_MAX);
    const why = clean(a.why, c, WHY_MAX);
    const steps = a.steps.map((s) => clean(s, c, STEP_MAX));
    if (evidence.length === 0 || title.badPull || why.badPull || steps.some((s) => s.badPull)) {
      tally.removed += 1;
      return;
    }
    let priority = a.priority;
    if (priority === "critical" && !evidence.some((e) => c.blocking.has(e))) {
      priority = "high";
      lowered += 1;
    }
    actions.push({ index, title: title.text, area: a.area, priority, why: why.text, steps: steps.map((s) => s.text), evidence });
  });

  const risks: CheckedPlan["risks"] = [];
  for (const r of raw.risks) {
    const evidence = validIds(r.evidence, known, RISK_EVIDENCE_MAX);
    const risk = clean(r.risk, c, RISK_MAX);
    if (evidence.length === 0 || risk.badPull) {
      tally.removed += 1;
      continue;
    }
    risks.push({ risk: risk.text, evidence });
  }

  if (actions.length === 0) return err("NO_VALID_ACTIONS");

  actions.sort((x, y) => rank(x.priority) - rank(y.priority) || x.index - y.index);

  const items = <T extends RawItem>(list: readonly T[] | undefined, limit = SECTION_ITEMS_MAX) => checkItems(list, c, known, limit, tally);
  const sections = {
    rootCauses: items(raw.rootCauses),
    currentState: items(raw.currentState),
    migration: items(raw.migration),
    testing: items(raw.testing),
    deployment: items(raw.deployment),
    roadmap: {
      firstWeek: items(raw.roadmap?.firstWeek, ROADMAP_ITEMS_MAX),
      firstMonth: items(raw.roadmap?.firstMonth, ROADMAP_ITEMS_MAX),
      later: items(raw.roadmap?.later, ROADMAP_ITEMS_MAX),
    },
    decision: checkDecision(raw.decision, c, known, tally),
  };

  return ok({
    plan: {
      summary: clean(raw.summary, c, SUMMARY_MAX).text,
      actions: actions.map(({ index: _index, ...a }) => a),
      risks,
      unknowns: raw.unknowns.map((u) => clean(u, c, UNKNOWN_MAX).text),
      ...sections,
    },
    removed: tally.removed,
    lowered,
    capped: tally.capped,
  });
}
