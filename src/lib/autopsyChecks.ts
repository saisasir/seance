import type { Autopsy } from "./autopsy";
import { neutralizeDates } from "./textSafety";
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
export function allowedDeathDates(
  vitals: Pick<VitalSigns, "lastRealCommitDate" | "metadata"> & Partial<Pick<VitalSigns, "lastReleaseDate" | "lastMergedPullRequestDate">>,
): string[] {
  // signal-depth: the last release and the last human merge are GitHub dates too, so they are allowed.
  const days = [
    isoDay(vitals.lastRealCommitDate),
    isoDay(vitals.metadata.pushedAt),
    isoDay(vitals.lastReleaseDate),
    isoDay(vitals.lastMergedPullRequestDate),
  ];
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

/**
 * Every written date in the analyst's free text becomes "unknown", unless it is one of the allowed YYYY-MM-DD dates
 * that code read from GitHub. The date fields themselves are left to checkTimeOfDeath.
 */
export function neutralizeAutopsyDates<A extends Autopsy>(autopsy: A, allowed: readonly string[]): A {
  const set = new Set(allowed);
  const clean = (s: string) => neutralizeDates(s, set);
  return {
    ...autopsy,
    causeOfDeath: clean(autopsy.causeOfDeath),
    timeOfDeath: { ...autopsy.timeOfDeath, reason: clean(autopsy.timeOfDeath.reason) },
    whatItWasMeantToDo: clean(autopsy.whatItWasMeantToDo),
    whatBrokeIt: autopsy.whatBrokeIt.map(clean),
    resurrectionSteps: autopsy.resurrectionSteps.map(clean),
    evidence: autopsy.evidence.map(clean),
    modernAlternatives: autopsy.modernAlternatives.map((a) => ({ ...a, oneLiner: clean(a.oneLiner) })),
  };
}

export const ALIVE_NO_PROBLEMS = "No problems show in the data. Nothing is waiting for an answer, and the project has a license.";

/** The vital signs that the status rules read. The signal-depth numbers are optional for older callers. */
export type ProblemFacts = Pick<VitalSigns, "status" | "backlog" | "percentUnansweredIssues" | "hasLicense" | "samples" | "metadata"> &
  Partial<Pick<VitalSigns, "daysSinceLastRelease" | "daysSinceLastMergedPullRequest" | "distinctContributors12m" | "issueCloseRate">>;

const PERCENT_TOLERANCE = 1;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const LICENSE = /\blicen[cs]e/i;

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/**
 * The counts an alive repository's problems may cite: backlog, unanswered issues, and the issue sample, plus
 * (signal-depth) the release age, the merge age, and the contributor count.
 */
function backedCounts(v: ProblemFacts): number[] {
  const counts = [v.backlog.openIssues, v.backlog.openPullRequests, v.metadata.openIssuesAndPullRequests, v.samples.issues];
  for (const n of [v.backlog.daysSinceOldestOpenPullRequest, v.daysSinceLastRelease, v.daysSinceLastMergedPullRequest, v.distinctContributors12m]) {
    if (n !== null && n !== undefined) counts.push(n);
  }
  return counts;
}

/** Shares an item may cite, within 1 percentage point: the unanswered share and the close rate. */
function backedShares(v: ProblemFacts): number[] {
  return [v.percentUnansweredIssues, v.issueCloseRate].filter((p): p is number => p !== null && p !== undefined);
}

/**
 * True when the vital signs back a whatBrokeIt item: every number in it is a backlog, unanswered-issue, or
 * sample number, and it cites at least one, or it is about the license and GitHub found none.
 * A number check, not a meaning check: it stops invented numbers and unsupported claims, not every misreading.
 */
export function isBackedItem(item: string, v: ProblemFacts): boolean {
  const numbers = (item.match(NUMBER) ?? []).map((n) => Number(n.replace(/,/g, "")));
  const counts = backedCounts(v);
  const shares = backedShares(v);
  const allBacked = numbers.every((n) => counts.includes(n) || shares.some((p) => Math.abs(n - p) < PERCENT_TOLERANCE));
  if (!allBacked) return false;
  return numbers.length > 0 || (!v.hasLicense && LICENSE.test(item));
}

/** A short fixed list of an alive repository's problems, built only from the vital signs. */
export function aliveProblems(v: ProblemFacts): string[] {
  const { openIssues, openPullRequests, pullRequestLimitReached, daysSinceOldestOpenPullRequest } = v.backlog;
  const items: string[] = [];
  // With a full page of pull requests, openIssues is an upper bound and openPullRequests a lower bound.
  if (openIssues > 0) items.push(`${pullRequestLimitReached ? "Up to " : ""}${plural(openIssues, "open issue")}.`);
  if (openPullRequests > 0) {
    const count = pullRequestLimitReached ? `At least ${plural(openPullRequests, "open pull request")}` : plural(openPullRequests, "open pull request");
    const oldest = daysSinceOldestOpenPullRequest === null ? "" : `, the oldest waiting ${plural(daysSinceOldestOpenPullRequest, "day")}`;
    items.push(`${count}${oldest}.`);
  }
  const percent = v.percentUnansweredIssues;
  if (percent !== null && percent > 0 && v.samples.issues > 0) {
    items.push(`No reply on ${Math.round(percent)}% of the ${plural(v.samples.issues, "most recent issue")}.`);
  }
  if (!v.hasLicense) items.push("GitHub found no license, so the terms for reuse are unclear.");
  return items.length > 0 ? items : [ALIVE_NO_PROBLEMS];
}

/**
 * Code checks whatBrokeIt against the status. A complete project has nothing broken. An alive project keeps
 * the analyst's list only when the vital signs back every item; otherwise code builds the list from the numbers.
 * A dead project's list is left alone.
 */
export function applyStatusRules<A extends Pick<Autopsy, "whatBrokeIt">>(autopsy: A, v: ProblemFacts): A {
  if (v.status === "complete") return { ...autopsy, whatBrokeIt: [NOTHING_BROKEN] };
  if (v.status === "alive" && !autopsy.whatBrokeIt.every((item) => isBackedItem(item, v))) {
    return { ...autopsy, whatBrokeIt: aliveProblems(v) };
  }
  return autopsy;
}
