import type { VitalSigns } from "./schemas";
// The death timeline: dated facts from the vital signs, and trends read from the commit sample. Pure, no network.
// See .kiro/specs/death-timeline. It never states a date of death.
export const EVENT_ORDER = ["created", "last-commit", "last-release", "last-merge", "last-push"] as const;
export type TimelineEventId = (typeof EVENT_ORDER)[number];
export type TimelineEvent = { id: TimelineEventId; date: string; label: string; source: string };
export type UndatedFact = { id: "archived" | "commit" | "release" | "merge" | "push"; text: string };
export type TimelineTrend = { id: "busiest-year" | "latest-year" | "direction"; text: string };
export type Timeline = {
  /** Oldest first. Every date was returned by GitHub. */
  events: TimelineEvent[];
  /** Facts with no usable date: archived, or a date that is missing or unknown. */
  undated: UndatedFact[];
  /** The days since the freshest activity, or "unknown". */
  quiet: string;
  /** Readings of the commit sample. Empty when the sample holds no commit. */
  trends: TimelineTrend[];
  /** What the trends rest on, or why there are none. */
  basis: string;
};
const DAY_MS = 86_400_000;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
/** The date when it is a real calendar day that is not after `limit`, otherwise null. */
function usableDate(value: string | null, limit: number): string | null {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value) : null;
  if (!m || !value) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(Date.UTC(y, mo - 1, d));
  const real = day.getUTCFullYear() === y && day.getUTCMonth() === mo - 1 && day.getUTCDate() === d;
  return real && day.getTime() <= limit ? value : null;
}
const SOURCE_WORDS = { commit: "last human commit", release: "last release", "merged-pr": "last merged pull request", none: "" } as const;
export function buildTimeline(v: VitalSigns): Timeline {
  // A date one day past the moment the vital signs were read is a time-zone slip, anything later is wrong.
  const fetched = Date.parse(v.fetchedAt);
  const limit = (Number.isNaN(fetched) ? Date.now() : fetched) + DAY_MS;
  const events: TimelineEvent[] = [];
  const undated: UndatedFact[] = [];
  const add = (id: TimelineEventId, value: string | null, label: string, source: string, missing: UndatedFact["id"] | null, missingText: string) => {
    const date = usableDate(value, limit);
    if (date) events.push({ id, date, label, source });
    else if (missing) undated.push({ id: missing, text: missingText });
  };
  add("created", v.metadata.createdAt, "Repository created", "GitHub repository record", null, "");
  add("last-commit", v.lastRealCommitDate, "Last commit by a person", "GitHub commits, bots left out", "commit", "Last commit by a person: none found in the sample.");
  const releaseGap = v.unavailableSignals.includes("release")
    ? "Latest release: unknown. GitHub did not answer."
    : "Latest release: none found.";
  add("last-release", v.lastReleaseDate, "Latest release published", "GitHub releases", "release", releaseGap);
  const mergeGap = v.unavailableSignals.includes("mergedPulls")
    ? "Last merged pull request: unknown. GitHub did not answer."
    : "Last merged pull request opened by a person: none found among the 30 most recently closed.";
  add("last-merge", v.lastMergedPullRequestDate, "Last pull request merged, opened by a person", "GitHub pull requests", "merge", mergeGap);
  add(
    "last-push",
    v.metadata.pushedAt,
    "Last push of any kind (a bot can cause it)",
    "GitHub repository record",
    "push",
    "Last push: unknown.",
  );
  if (v.archived) undated.unshift({ id: "archived", text: "Archived on GitHub, so it is read-only. GitHub does not say when." });
  // Oldest first. The same date keeps the fixed order of EVENT_ORDER.
  events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || EVENT_ORDER.indexOf(a.id) - EVENT_ORDER.indexOf(b.id));
  const source = SOURCE_WORDS[v.activitySource];
  const quiet =
    v.daysSinceLastActivity === null || source === ""
      ? "Days since the freshest activity: unknown."
      : `${plural(v.daysSinceLastActivity, "day", "days")} since the freshest activity (the ${source}).`;
  const total = v.commitsPerYear.reduce((sum, y) => sum + y.commits, 0);
  if (total === 0) {
    return { events, undated, quiet, trends: [], basis: "The commit sample holds no commit, so no trend can be read." };
  }
  // The busiest year. A tie goes to the most recent year.
  const busiest = v.commitsPerYear.reduce((best, y) => (y.commits >= best.commits ? y : best));
  const latest = v.commitsPerYear[v.commitsPerYear.length - 1];
  const trends: TimelineTrend[] = [
    { id: "busiest-year", text: `Busiest year in the sample: ${busiest.year} (${plural(busiest.commits, "commit", "commits")}).` },
  ];
  if (latest) trends.push({ id: "latest-year", text: `Latest year in the sample: ${latest.year} (${plural(latest.commits, "commit", "commits")}).` });
  trends.push({ id: "direction", text: v.commitTrend === "unknown" ? "The commit trend is unknown." : `The recent commit trend reads as ${v.commitTrend}.` });
  const limitNote = v.samples.commitLimitReached ? " The sample limit was reached, so older commits are not counted." : "";
  return { events, undated, quiet, trends, basis: `Inferred from a sample of ${plural(v.samples.commits, "commit", "commits")}, bots left out.${limitNote}` };
}
