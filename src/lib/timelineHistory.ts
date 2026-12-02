import { formatIsoDate } from "./format";
import type { ReleaseReport } from "./releaseHistory";
import { releasesPerYear } from "./releaseHistory";
import type { VitalSigns } from "./schemas";
// The extra readings of the project timeline: releases, contributors, issues, pull requests and the archive note.
// Pure. Every date comes from GitHub, and nothing is drawn from a single number. See .kiro/specs/timeline-history.
export type ReleaseEvent = { tag: string; name: string | null; date: string; url: string | null; prerelease: boolean };
export type ReleaseHistory =
  | { state: "unavailable"; text: string }
  | { state: "none"; text: string }
  | {
      state: "ok";
      /** Oldest first. Verified: GitHub returned each date. */
      events: ReleaseEvent[];
      lastText: string;
      perYear: { year: number; count: number }[];
      capNote: string | null;
      undatedNote: string | null;
    };
export type ContributorHistory =
  | { kind: "ok"; perYear: { year: number; authors: number }[]; basis: string }
  | { kind: "unknown"; text: string };
export type History = {
  releases: ReleaseHistory;
  contributors: ContributorHistory;
  /** Facts dated by the time the report was read. */
  issues: string[];
  pulls: string[];
  /** Set only for an archived repository. */
  archive: string | null;
};
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
function releaseHistory(report: ReleaseReport | null): ReleaseHistory {
  if (report === null || !report.available) {
    return { state: "unavailable", text: "Release history is unavailable. GitHub did not answer. Try again in a few minutes." };
  }
  if (report.releases.length === 0) {
    const left = report.undated > 0 ? ` ${plural(report.undated, "release was", "releases were")} left out because GitHub gave no usable date.` : "";
    return { state: "none", text: `No releases found.${left}` };
  }
  const events = report.releases
    .map((r) => ({ tag: r.tag, name: r.name, date: r.publishedAt, url: r.url, prerelease: r.prerelease }))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const newest = events[events.length - 1];
  return {
    state: "ok",
    events,
    lastText: `Last release: ${formatIsoDate(newest?.date)}.`,
    perYear: releasesPerYear(report.releases),
    capNote: report.capped ? "Showing the latest 100 releases." : null,
    undatedNote:
      report.undated === 0
        ? null
        : report.undated === 1
          ? "1 release was left out because GitHub gave it no usable date."
          : `${report.undated.toLocaleString("en-US")} releases were left out because GitHub gave them no usable date.`,
  };
}
function contributorHistory(v: VitalSigns): ContributorHistory {
  if (!v.authorsPerYear) return { kind: "unknown", text: "Contributors per year: unknown. This report was saved before Séance counted them." };
  if (v.samples.commits === 0) return { kind: "unknown", text: "Contributors per year: unknown. The commit sample holds no commit." };
  const limit = v.samples.commitLimitReached ? " The sample limit was reached, so older years may look emptier than they were." : "";
  return {
    kind: "ok",
    perYear: v.authorsPerYear,
    basis: `Inferred from a sample: distinct people who made a commit in each year, from a sample of the latest ${plural(v.samples.commits, "commit", "commits")}, bots left out.${limit}`,
  };
}
function issueFacts(v: VitalSigns): string[] {
  const on = `On ${formatIsoDate(v.fetchedAt)}`;
  const bound = v.backlog.pullRequestLimitReached ? " This is an upper bound, because 100 or more pull requests are open." : "";
  const facts = [`${on}: ${plural(v.backlog.openIssues, "open issue", "open issues")}.${bound}`];
  facts.push(
    v.percentUnansweredIssues === null || v.samples.issues === 0
      ? "Share of sampled issues with no reply: unknown. No issue was sampled."
      : `${Math.round(v.percentUnansweredIssues)}% of the latest ${v.samples.issues} sampled issues have no reply.`,
  );
  facts.push("The age of the oldest unanswered issue and a history of open issues are not collected, so no build-up is drawn.");
  return facts;
}
function pullFacts(v: VitalSigns): string[] {
  const on = `On ${formatIsoDate(v.fetchedAt)}`;
  const open = v.backlog.openPullRequests;
  const oldest =
    open === 0
      ? ""
      : v.backlog.daysSinceOldestOpenPullRequest === null
        ? " The age of the oldest is unknown."
        : ` The oldest is ${plural(v.backlog.daysSinceOldestOpenPullRequest, "day", "days")} old.`;
  const more = v.backlog.pullRequestLimitReached ? " GitHub was asked for 100, so more may be open." : "";
  const merged = v.lastMergedPullRequestDate
    ? `Last merged pull request opened by a person: ${formatIsoDate(v.lastMergedPullRequestDate)}.`
    : v.unavailableSignals.includes("mergedPulls")
      ? "Last merged pull request opened by a person: unknown. GitHub did not answer."
      : "Last merged pull request opened by a person: none found among the 30 most recently closed.";
  return [`${on}: ${plural(open, "open pull request", "open pull requests")}.${oldest}${more}`, merged];
}
function archiveNote(v: VitalSigns): string | null {
  if (!v.archived) return null;
  const said = "GitHub does not give the date a repository was archived.";
  const push = formatIsoDate(v.metadata.pushedAt);
  return push === "unknown"
    ? `${said} The last push date is unknown.`
    : `${said} The nearest known date is the last push, on ${push}. A bot can cause a push.`;
}
/** `releases` is null when the release list could not be read. Callers that are still waiting do not call this. */
export function buildHistory(v: VitalSigns, releases: ReleaseReport | null): History {
  return {
    releases: releaseHistory(releases),
    contributors: contributorHistory(v),
    issues: issueFacts(v),
    pulls: pullFacts(v),
    archive: archiveNote(v),
  };
}
