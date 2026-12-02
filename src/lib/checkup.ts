import { z } from "zod";
import { ADVISORY_ID, validPackageName } from "./ecosystem";
import { ECOSYSTEMS } from "./manifest/types";
import { repoFullName } from "./schemas";
import { EVIDENCE_SOURCES, RECOMMENDATIONS, TRIAGE_CLASSES, type TriageClass } from "./triage";

// The shapes shared by the check-up stream, the page, the share link and TRIAGE.md. Pure.
// See .kiro/specs/dependency-checkup.

export const CHECKUP_LIMITS = {
  /** Packages deep-checked through GitHub in one scan. */
  maxDeep: 10,
  /** Estimated GitHub calls in one scan. A deep check costs up to 9, and a fork check up to 11. */
  githubBudget: 130,
  deepCost: 9,
  forkCost: 11,
  /** Packages processed together before their rows are sent. */
  chunk: 25,
  /** Requests in flight at once. */
  concurrency: 6,
  osvBatch: 100,
  /** OSV advisory details fetched for severity in one scan. */
  osvDetails: 30,
} as const;

export const DEEP_LABELS = ["deep-checked", "not deep-checked", "deep check failed", "no source repository", "not looked up"] as const;

const text = (max: number) => z.string().max(max);

export const checkupRowSchema = z.object({
  ecosystem: z.enum(ECOSYSTEMS),
  name: z.string().min(1).max(214),
  requested: text(300),
  /** The exact installed version, or null when only a range is known. */
  installed: text(100).nullable(),
  kind: z.enum(["runtime", "dev"]),
  privateOrLocal: z.boolean(),
  class: z.enum(TRIAGE_CLASSES),
  recommendation: z.enum(RECOMMENDATIONS).nullable(),
  reasons: z.array(text(300)).min(1).max(24),
  evidence: z.array(z.object({ source: z.enum(EVIDENCE_SOURCES), fact: text(300) })).max(24),
  deepLabel: z.enum(DEEP_LABELS),
  /** The version deps.dev marks as the default, or null. */
  latestVersion: text(100).nullable(),
  weeklyDownloads: z.number().int().nonnegative().nullable(),
  /** The GitHub repository deps.dev lists as the source, usually declared by the package itself. */
  sourceRepo: repoFullName.nullable(),
  /** True when deps.dev lists the link as verified (not just package metadata). */
  sourceRepoVerified: z.boolean(),
  /** Advisory IDs on the checked version, at most 10, for links to osv.dev built by code. */
  advisoryIds: z.array(z.string().regex(ADVISORY_ID)).max(10),
});
export type CheckupRow = z.infer<typeof checkupRowSchema>;

export const countsSchema = z.object({
  Healthy: z.number().int().nonnegative(),
  "Finished-Stable": z.number().int().nonnegative(),
  Watch: z.number().int().nonnegative(),
  Critical: z.number().int().nonnegative(),
  Unknown: z.number().int().nonnegative(),
});
export type ClassCounts = z.infer<typeof countsSchema>;

export function countClasses(rows: readonly { class: TriageClass }[]): ClassCounts {
  const counts: ClassCounts = { Healthy: 0, "Finished-Stable": 0, Watch: 0, Critical: 0, Unknown: 0 };
  for (const r of rows) counts[r.class] += 1;
  return counts;
}

/** Whether a name may be put in a registry URL. Rows come from our own stream, but the check is cheap. */
export const linkableName = (name: string): boolean => validPackageName(name);

export const rowKey = (r: { ecosystem: string; name: string }): string => `${r.ecosystem}:${r.name}`;

// ---- Stream events ----

export const CHECKUP_ERROR_CODES = [
  "TOO_LARGE",
  "UNREADABLE",
  "UNKNOWN_FORMAT",
  "NO_PACKAGES",
  "INVALID_URL",
  "NO_MANIFEST",
  "GITHUB_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const;
export type CheckupErrorCode = (typeof CHECKUP_ERROR_CODES)[number];

const nat = z.number().int().nonnegative();

export const startEventSchema = z.object({
  type: z.literal("start"),
  total: nat,
  skipped: nat,
  /** Dev packages listed but not checked, because dev checking is off. */
  devListed: nat.default(0),
  ignored: nat.default(0),
  format: z.string().max(40),
});
export const packageEventSchema = z.object({ type: z.literal("package"), row: checkupRowSchema });
export const deepEventSchema = z.object({ type: z.literal("deep"), ecosystem: z.enum(ECOSYSTEMS), name: z.string().min(1).max(214), row: checkupRowSchema });
export const doneEventSchema = z.object({
  type: z.literal("done"),
  counts: countsSchema,
  notDeepChecked: nat,
  deepChecked: nat,
  /** True when the GitHub call budget stopped further deep checks. */
  budgetReached: z.boolean(),
  /** Packages left unchecked because the scan ran out of time. */
  timedOut: nat,
});
export const errorEventSchema = z.object({ type: z.literal("error"), code: z.enum(CHECKUP_ERROR_CODES) });

export const checkupEventSchema = z.discriminatedUnion("type", [startEventSchema, packageEventSchema, deepEventSchema, doneEventSchema, errorEventSchema]);
export type CheckupEvent = z.infer<typeof checkupEventSchema>;
export type StartEvent = z.infer<typeof startEventSchema>;
export type DoneEvent = z.infer<typeof doneEventSchema>;

// ---- What the page holds while a scan streams in ----

export type CheckupState = {
  phase: "idle" | "running" | "done" | "error" | "interrupted";
  start: StartEvent | null;
  rows: CheckupRow[];
  done: DoneEvent | null;
  errorCode: CheckupErrorCode | null;
};
export const INITIAL_STATE: CheckupState = { phase: "idle", start: null, rows: [], done: null, errorCode: null };

/** Applies one event. A `deep` event replaces the row with the same ecosystem and name. */
export function reduceEvent(state: CheckupState, event: CheckupEvent): CheckupState {
  switch (event.type) {
    case "start":
      return { ...INITIAL_STATE, phase: "running", start: event };
    case "package":
      return { ...state, phase: "running", rows: [...state.rows, event.row] };
    case "deep": {
      const key = rowKey(event);
      const at = state.rows.findIndex((r) => rowKey(r) === key);
      if (at < 0) return state;
      const rows = state.rows.slice();
      rows[at] = event.row;
      return { ...state, rows };
    }
    case "done":
      return { ...state, phase: "done", done: event };
    case "error":
      return { ...state, phase: "error", errorCode: event.code };
  }
}

/** The stream ended. A scan that ended without `done` or `error` was interrupted. */
export function endOfStream(state: CheckupState): CheckupState {
  return state.phase === "running" || state.phase === "idle" ? { ...state, phase: "interrupted" } : state;
}
