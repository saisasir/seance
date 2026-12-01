import { z } from "zod";
import { evidenceEntrySchema, type Catalogue } from "./evidence";
import { err, ok, type Result } from "./result";
import { repoFullName } from "./schemas";
import { neutralizeDates, PULL_REF, stripLinks } from "./textSafety";

// The recovery plan: the AI writes it, code checks it. See .kiro/specs/recovery-architect.
// The AI may cite evidence IDs from the catalogue and nothing else. Whatever code cannot match is removed.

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

const id = z.string().min(1).max(220);

/**
 * What the AI may return. Evidence lists allow a few extra IDs here, because some will be removed by the checks and
 * a retry costs an AI call. The checked plan keeps at most 4 (actions) and 3 (risks).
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
});
export type RawPlan = z.infer<typeof rawPlanSchema>;

export const checkedPlanSchema = z.object({
  summary: z.string().min(1).max(SUMMARY_MAX),
  actions: z
    .array(
      z.object({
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
  risks: z.array(z.object({ risk: z.string().min(1).max(RISK_MAX), evidence: z.array(id).min(1).max(RISK_EVIDENCE_MAX) })).max(5),
  unknowns: z.array(z.string().min(1).max(UNKNOWN_MAX)).max(5),
});
export type CheckedPlan = z.infer<typeof checkedPlanSchema>;

/** The report the plan route returns. The catalogue is included so the UI can show what each ID points to. */
export const planReportSchema = z
  .object({
    owner: z.string(),
    repo: z.string(),
    fullName: repoFullName,
    generatedAt: z.iso.datetime({ offset: true }),
    plan: checkedPlanSchema,
    catalogue: z.array(evidenceEntrySchema).min(1).max(60),
    /** Actions and risks the checks removed, so the reader knows some AI output was discarded. */
    removed: z.number().int().nonnegative(),
    /** Critical priorities lowered to high because no blocking evidence was cited. */
    lowered: z.number().int().nonnegative(),
  })
  .superRefine((report, ctx) => {
    const known = new Set(report.catalogue.map((e) => e.id));
    const cited = [...report.plan.actions.flatMap((a) => a.evidence), ...report.plan.risks.flatMap((r) => r.evidence)];
    for (const c of cited) {
      if (!known.has(c)) ctx.addIssue({ code: "custom", message: `evidence ${c} is not in the catalogue`, path: ["plan"] });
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
export type CheckResult = { plan: CheckedPlan; removed: number; lowered: number };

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

const rank = (p: Priority) => PRIORITIES.indexOf(p);

/**
 * Removes what the evidence does not support: unknown IDs, invented pull requests, links, and dates. Lowers a
 * critical priority that cites no blocking evidence. Orders actions critical first. Fails when no action is left.
 */
export function checkPlan(raw: RawPlan, c: Catalogue): Result<CheckResult, PlanCheckError> {
  const known = new Set(c.entries.map((e) => e.id));
  let removed = 0;
  let lowered = 0;

  const actions: (CheckedPlan["actions"][number] & { index: number })[] = [];
  raw.actions.forEach((a, index) => {
    const evidence = validIds(a.evidence, known, ACTION_EVIDENCE_MAX);
    const title = clean(a.title, c, TITLE_MAX);
    const why = clean(a.why, c, WHY_MAX);
    const steps = a.steps.map((s) => clean(s, c, STEP_MAX));
    if (evidence.length === 0 || title.badPull || why.badPull || steps.some((s) => s.badPull)) {
      removed += 1;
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
      removed += 1;
      continue;
    }
    risks.push({ risk: risk.text, evidence });
  }

  if (actions.length === 0) return err("NO_VALID_ACTIONS");

  actions.sort((x, y) => rank(x.priority) - rank(y.priority) || x.index - y.index);

  return ok({
    plan: {
      summary: clean(raw.summary, c, SUMMARY_MAX).text,
      actions: actions.map(({ index: _index, ...a }) => a),
      risks,
      unknowns: raw.unknowns.map((u) => clean(u, c, UNKNOWN_MAX).text),
    },
    removed,
    lowered,
  });
}
