import type { ReadmeSignal } from "./readmeSignal";

export const STATUSES = ["alive", "complete", "dead"] as const;
export type RepoStatus = (typeof STATUSES)[number];

export type StatusSignals = {
  /** Days since the last commit by a human. Null when the sample has no human commit. */
  daysSinceLastRealCommit: number | null;
  openIssueCount: number;
  percentUnansweredIssues: number | null;
  issuesSampled: number;
  openPullRequestCount: number;
  daysSinceOldestOpenPullRequest: number | null;
  archived: boolean;
  readmeSignal: ReadmeSignal;
  /** "owner/repo" named by a "moved" README, or null. */
  movedTo: string | null;
  /** Shown for context only. Stars and forks never change the status. */
  stars: number;
  forks: number;
};

export type StatusResult = { status: RepoStatus; reasons: string[] };

const ALIVE_DAYS = 365;
const DECAY_DAYS = 730;
const MIN_ISSUES_FOR_SHARE = 5;
const UNANSWERED_DECAY_PERCENT = 50;
const STALE_PR_COUNT = 3;
const STALE_PR_DAYS = 365;

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** Null (no human commit in the sample) counts as stale: there is no evidence of recent work. */
const staleFor = (days: number | null, limit: number, strict = false) =>
  days === null || (strict ? days > limit : days >= limit);

function lastCommitText(days: number | null): string {
  if (days === null) return "No human commit was found in the sampled commits";
  if (days === 0) return "The last human commit was today";
  return `The last human commit was ${plural(days, "day")} ago`;
}

function decayDetails(s: StatusSignals): string[] {
  const details: string[] = [];
  if (s.percentUnansweredIssues !== null && s.issuesSampled >= MIN_ISSUES_FOR_SHARE && s.percentUnansweredIssues >= UNANSWERED_DECAY_PERCENT) {
    details.push(`${Math.round(s.percentUnansweredIssues)}% of the ${s.issuesSampled} most recent issues have no reply`);
  }
  if (s.openPullRequestCount >= STALE_PR_COUNT && s.daysSinceOldestOpenPullRequest !== null && s.daysSinceOldestOpenPullRequest >= STALE_PR_DAYS) {
    details.push(
      `${plural(s.openPullRequestCount, "pull request")} are waiting, the oldest for ${plural(s.daysSinceOldestOpenPullRequest, "day")}`,
    );
  }
  return details;
}

/**
 * Alive, complete, or dead, from fixed rules applied in order. Pure and deterministic.
 * See .kiro/specs/status-and-hardening/requirements.md, Requirement 1.2.
 */
export function classifyStatus(s: StatusSignals): StatusResult {
  const noBacklogGuard =
    s.openIssueCount === 0 &&
    s.openPullRequestCount === 0 &&
    !s.archived &&
    s.readmeSignal !== "deprecated" &&
    s.readmeSignal !== "moved";

  const dead: string[] = [];
  if (s.archived) dead.push("GitHub marks the repository as archived, so it is read-only.");
  if (s.readmeSignal === "deprecated") dead.push("The README says the project is deprecated or no longer maintained.");

  const decay = noBacklogGuard ? [] : decayDetails(s);
  if (staleFor(s.daysSinceLastRealCommit, DECAY_DAYS) && decay.length > 0) {
    dead.push(`${lastCommitText(s.daysSinceLastRealCommit)}, and ${decay.join(", and ")}.`);
  }

  // A move mentioned in the README makes a project dead only when nobody has committed for a year. A README
  // that mentions a move while a person is still committing is a note, not a death. See
  // .kiro/specs/readme-signal-precision. The new location comes from README text, so it never goes into a
  // reason. The UI shows it as a link.
  const movedAndQuiet = s.readmeSignal === "moved" && staleFor(s.daysSinceLastRealCommit, ALIVE_DAYS, true);
  if (movedAndQuiet) {
    dead.push(
      s.movedTo
        ? "The README says the project moved to another GitHub repository."
        : "The README says the project moved, but it names no GitHub repository as the new home.",
    );
  }

  const seekingStale = s.readmeSignal === "seeking-maintainer" && staleFor(s.daysSinceLastRealCommit, ALIVE_DAYS, true);
  if (seekingStale && !noBacklogGuard) {
    dead.push("The README asks for a new maintainer, and there has been no human commit for over a year.");
  }

  if (dead.length > 0) return { status: "dead", reasons: dead };

  if (s.daysSinceLastRealCommit !== null && s.daysSinceLastRealCommit <= ALIVE_DAYS) {
    const reasons = [`${lastCommitText(s.daysSinceLastRealCommit)}.`];
    if (s.readmeSignal === "moved") {
      reasons.push("The README mentions a move, but there was a human commit within the last year, so the project is still active.");
    }
    if (s.readmeSignal === "seeking-maintainer") reasons.push("The README asks for a new maintainer.");
    return { status: "alive", reasons };
  }

  const reasons = [`${lastCommitText(s.daysSinceLastRealCommit)}, but nothing in the data points to decay.`];
  reasons.push(
    s.openIssueCount === 0 && s.openPullRequestCount === 0
      ? "There are no open issues or pull requests waiting for an answer."
      : `${plural(s.openIssueCount, "open issue")} and ${plural(s.openPullRequestCount, "open pull request")}, without the unanswered issues or stale pull requests that mark decay.`,
  );
  if (s.readmeSignal === "seeking-maintainer") reasons.push("The README asks for a new maintainer, but nothing is waiting for one.");
  return { status: "complete", reasons };
}
