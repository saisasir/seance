import type { RevivalLabel } from "./schemas";
import type { RepoStatus } from "./status";

export type ScoreInputs = {
  daysSinceLastRealCommit: number | null;
  percentUnansweredIssues: number | null;
  activeForkCount: number;
  hasLicense: boolean;
  archived: boolean;
  /** Open issues plus open pull requests (GitHub's open_issues_count). */
  backlog: number;
};

export type ScoreBreakdown = {
  recency: number;
  issues: number;
  forks: number;
  license: number;
  noBacklog: number;
  notArchived: number;
};

/** Maximum points per part. They add up to 100. */
export const SCORE_MAX: ScoreBreakdown = {
  recency: 25,
  issues: 20,
  forks: 15,
  license: 10,
  noBacklog: 15,
  notArchived: 15,
};

export type RevivalScore = { score: number; label: RevivalLabel; breakdown: ScoreBreakdown };

export const COMPLETE_LABEL = "Complete, resting peacefully" satisfies RevivalLabel;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const wholeNonNegative = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export function recencyPoints(days: number | null): number {
  if (days === null || Number.isNaN(days)) return 0; // Unknown recency earns nothing.
  const d = Math.max(0, days);
  if (d <= 180) return 25;
  if (d <= 365) return 19;
  if (d <= 730) return 13;
  if (d <= 1460) return 6;
  return 0;
}

export function issuePoints(percentUnanswered: number | null): number {
  if (percentUnanswered === null || Number.isNaN(percentUnanswered)) return 10;
  return Math.round((100 - clamp(percentUnanswered, 0, 100)) * 0.2);
}

export function forkPoints(activeForkCount: number): number {
  return Math.min(wholeNonNegative(activeForkCount), 3) * 5;
}

export function backlogPoints(backlog: number): number {
  const n = wholeNonNegative(backlog);
  if (n === 0) return 15;
  if (n <= 3) return 10;
  if (n <= 10) return 5;
  return 0;
}

export function labelFor(score: number): Exclude<RevivalLabel, typeof COMPLETE_LABEL> {
  if (score >= 70) return "Easy to revive";
  if (score >= 40) return "Hard but possible";
  return "Let it rest";
}

/** Complete projects get a calm label, and their score reads as health, not revival difficulty. */
export function revivalLabel(score: number, status: RepoStatus): RevivalLabel {
  return status === "complete" ? COMPLETE_LABEL : labelFor(score);
}

export function revivalScore(inputs: ScoreInputs, status?: RepoStatus): RevivalScore {
  const breakdown: ScoreBreakdown = {
    recency: recencyPoints(inputs.daysSinceLastRealCommit),
    issues: issuePoints(inputs.percentUnansweredIssues),
    forks: forkPoints(inputs.activeForkCount),
    license: inputs.hasLicense ? 10 : 0,
    noBacklog: backlogPoints(inputs.backlog),
    notArchived: inputs.archived ? 0 : 15,
  };
  const score = Object.values(breakdown).reduce((sum, points) => sum + points, 0);
  return { score, label: status ? revivalLabel(score, status) : labelFor(score), breakdown };
}
