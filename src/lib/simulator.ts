import { revivalScore, SCORE_MAX, type RevivalScore, type ScoreBreakdown, type ScoreInputs } from "./score";
import type { VitalSigns } from "./schemas";
// The resurrection simulator: the published score rules, applied to a copy of the inputs with some fixes ticked.
// Arithmetic only, never a prediction. Pure, no network. See .kiro/specs/resurrection-simulator.
export const SCENARIO_IDS = ["fresh-activity", "license", "answer-issues", "triage-backlog", "fix-ci", "unarchive", "test-coverage"] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];
export type Scenario = {
  id: ScenarioId;
  title: string;
  /** What the simulator assumes when it is ticked. */
  assumption: string;
  /** False when ticking it could change nothing for this project. */
  available: boolean;
  /** Why it is not available, or why it is not measured. */
  reason: string | null;
  /** False for a scenario Séance has no way to measure. It never changes the score. */
  measured: boolean;
};
/** The same inputs the real score was computed from (see vitals.ts). */
export function scoreInputsFrom(v: VitalSigns): ScoreInputs {
  return {
    daysSinceLastActivity: v.daysSinceLastActivity,
    percentUnansweredIssues: v.percentUnansweredIssues,
    issueCloseRate: v.issueCloseRate,
    activeForkCount: v.activeForkCount,
    hasLicense: v.hasLicense,
    archived: v.archived,
    backlog: v.backlog.openIssues + v.backlog.openPullRequests,
    ciStatus: v.ciStatus,
  };
}
/** True when the score rebuilt from the vital signs is the score on the page. Otherwise the simulator stays off. */
export function baselineMatches(v: VitalSigns): boolean {
  const rebuilt = revivalScore(scoreInputsFrom(v), v.status);
  return rebuilt.score === v.revival.score && SCENARIO_PARTS.every((k) => rebuilt.breakdown[k] === v.revival.breakdown[k]);
}
const SCENARIO_PARTS = Object.keys(SCORE_MAX) as (keyof ScoreBreakdown)[];
/** Test coverage has no entry: Séance cannot measure it, so it has nothing to change. */
const APPLY: Record<Exclude<ScenarioId, "test-coverage">, (i: ScoreInputs) => ScoreInputs> = {
  "fresh-activity": (i) => ({ ...i, daysSinceLastActivity: 0 }),
  license: (i) => ({ ...i, hasLicense: true }),
  "answer-issues": (i) => ({ ...i, percentUnansweredIssues: 0 }),
  "triage-backlog": (i) => ({ ...i, backlog: Math.min(i.backlog, 3) }),
  "fix-ci": (i) => ({ ...i, ciStatus: "passing" }),
  unarchive: (i) => ({ ...i, archived: false }),
};
export function scenariosFor(v: VitalSigns): Scenario[] {
  const i = scoreInputsFrom(v);
  const row = (id: ScenarioId, title: string, assumption: string, available: boolean, reason: string | null, measured = true): Scenario => ({
    id,
    title,
    assumption,
    available,
    reason: available ? null : reason,
    measured,
  });
  return [
    row("fresh-activity", "Ship a commit or release this week", "The freshest activity becomes today.", i.daysSinceLastActivity !== 0, "There is activity today already."),
    row("license", "Add a license", "The repository gets a license.", !i.hasLicense, "It already has a license."),
    row("answer-issues", "Answer the unanswered issues", "Every sampled issue has a reply.", i.percentUnansweredIssues !== 0, "No sampled issue is waiting for a reply."),
    row("triage-backlog", "Triage the backlog to 3 or fewer", "Open issues and pull requests drop to 3 at most.", i.backlog > 3, "The backlog is 3 or fewer already."),
    row("fix-ci", "Get the CI passing", "The CI on the default branch passes.", i.ciStatus !== "passing", "The CI already passes."),
    row("unarchive", "Unarchive the repository", "The repository is no longer archived.", i.archived, "It is not archived."),
    {
      id: "test-coverage",
      title: "Improve test coverage",
      assumption: "Séance does not measure test coverage.",
      available: true,
      reason: "Not measured: Séance does not measure test coverage, so this changes nothing.",
      measured: false,
    },
  ];
}
export type SimulatedPart = { key: keyof ScoreBreakdown; before: number; after: number; max: number };
export type SimulationResult = {
  baseline: RevivalScore;
  simulated: RevivalScore;
  /** Simulated minus real. Never negative. */
  delta: number;
  parts: SimulatedPart[];
  /** The ticked scenarios that were applied, in the fixed order of SCENARIO_IDS. */
  applied: ScenarioId[];
  /** Ticked scenarios that were left out, with the reason. */
  ignored: { id: ScenarioId; reason: string }[];
  /** Ticked scenarios that Séance cannot measure. */
  notMeasured: ScenarioId[];
};
export type Applied = Pick<SimulationResult, "applied" | "ignored" | "notMeasured"> & { inputs: ScoreInputs };
/** Applies the ticked scenarios to a copy of the inputs. The vital signs are never changed. */
export function applyTicked(v: VitalSigns, ticked: readonly ScenarioId[]): Applied {
  const catalogue = new Map(scenariosFor(v).map((s) => [s.id, s]));
  const wanted = SCENARIO_IDS.filter((id) => ticked.includes(id));
  const applied: ScenarioId[] = [];
  const ignored: SimulationResult["ignored"] = [];
  const notMeasured: ScenarioId[] = [];
  let inputs = scoreInputsFrom(v);
  for (const id of wanted) {
    const s = catalogue.get(id);
    if (!s) continue;
    if (!s.available) {
      ignored.push({ id, reason: s.reason ?? "It would change nothing." });
    } else if (id === "test-coverage") {
      notMeasured.push(id);
    } else {
      inputs = APPLY[id](inputs);
      applied.push(id);
    }
  }
  return { inputs, applied, ignored, notMeasured };
}
/** The numbers for a set of inputs: the real score, the score the same rules give for `inputs`, and the parts. */
export function buildResult(v: VitalSigns, done: Applied): SimulationResult {
  const baseline = revivalScore(scoreInputsFrom(v), v.status);
  const simulated = revivalScore(done.inputs, v.status);
  return {
    baseline,
    simulated,
    delta: simulated.score - baseline.score,
    parts: SCENARIO_PARTS.map((key) => ({ key, before: baseline.breakdown[key], after: simulated.breakdown[key], max: SCORE_MAX[key] })),
    applied: done.applied,
    ignored: done.ignored,
    notMeasured: done.notMeasured,
  };
}
export function simulate(v: VitalSigns, ticked: readonly ScenarioId[]): SimulationResult {
  return buildResult(v, applyTicked(v, ticked));
}
