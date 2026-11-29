import type { Autopsy } from "./autopsy";
import type { VitalSigns } from "./schemas";

export const UNVERIFIED_DATE_REASON = "No verified date. The analyst's date did not match any date in the GitHub data.";
export const UNVERIFIED_DATE_EVIDENCE =
  "Séance removed the analyst's time of death because it did not match the last human commit date or the last push date.";
export const NOTHING_BROKEN = "Nothing is broken. The data shows a finished project, not an abandoned one.";

/** UTC calendar date of an ISO timestamp, or null when it is missing or unreadable. */
export function isoDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

/**
 * The only dates the analyst may give as the time of death: the last human commit and the last push.
 * GitHub's REST API has no archive date, so there is no third option.
 */
export function allowedDeathDates(vitals: Pick<VitalSigns, "lastRealCommitDate" | "metadata">): string[] {
  const days = [isoDay(vitals.lastRealCommitDate), isoDay(vitals.metadata.pushedAt)];
  return [...new Set(days.filter((d): d is string => d !== null))];
}

/**
 * Keeps timeOfDeath.date only when it is one of the allowed dates. Otherwise the date becomes "unknown",
 * the reason is replaced, and evidence gets a note. Neither repeats the rejected date.
 */
export function checkTimeOfDeath<A extends Pick<Autopsy, "timeOfDeath" | "evidence">>(autopsy: A, allowed: readonly string[]): A {
  const { date } = autopsy.timeOfDeath;
  if (date === "unknown" || allowed.includes(date)) return autopsy;
  return {
    ...autopsy,
    timeOfDeath: { date: "unknown", reason: UNVERIFIED_DATE_REASON },
    evidence: [...autopsy.evidence, UNVERIFIED_DATE_EVIDENCE],
  };
}

/** A complete project has nothing broken. Code says so, whatever the analyst wrote. */
export function applyStatusRules<A extends Pick<Autopsy, "whatBrokeIt">>(autopsy: A, status: VitalSigns["status"]): A {
  return status === "complete" ? { ...autopsy, whatBrokeIt: [NOTHING_BROKEN] } : autopsy;
}
