import type { RevivalLabel } from "./schemas";
import type { CiStatus, RepoStatus } from "./status";

/** See .kiro/specs/signal-depth, Group 3. */
export type ScoreInputs = {
  /** The freshest of the last human commit, the last release, and the last human-merged pull request. */
  daysSinceLastActivity: number | null;
  percentUnansweredIssues: number | null;
  /** Closed sampled issues as a share of sampled issues, 0 to 100. Null with fewer than 5 sampled. */
  issueCloseRate: number | null;
  activeForkCount: number;
  hasLicense: boolean;
  archived: boolean;
  /** Open issues plus open pull requests (GitHub's open_issues_count). */
  backlog: number;
  ciStatus: CiStatus;
};

export type ScoreBreakdown = {
  activity: number;
  issues: number;
  forks: number;
  license: number;
  noBacklog: number;
  notArchived: number;
  ci: number;
};

/** Maximum points per part. They add up to 100. */
export const SCORE_MAX: ScoreBreakdown = {
  activity: 25,
  issues: 20,
  forks: 10,
  license: 10,
  noBacklog: 15,
  notArchived: 10,
  ci: 10,
};

export type RevivalScore = { score: number; label: RevivalLabel; breakdown: ScoreBreakdown };

export const COMPLETE_LABEL = "Complete, resting peacefully" satisfies RevivalLabel;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const wholeNonNegative = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
const known = (n: number | null): n is number => n !== null && !Number.isNaN(n);

/** Max 25, from the freshest activity. Unknown activity earns nothing. */
export function activityPoints(days: number | null): number {
  if (!known(days)) return 0;
  const d = Math.max(0, days);
  if (d <= 180) return 25;
  if (d <= 365) return 19;
  if (d <= 730) return 13;
  if (d <= 1460) return 6;
  return 0;
}

/** Max 12, from the share of recent issues with a reply. Unknown gives half. */
export function responsivenessPoints(percentUnanswered: number | null): number {
  if (!known(percentUnanswered)) return 6;
  return Math.round((100 - clamp(percentUnanswered, 0, 100)) * 0.12);
}

/** Max 8, from the share of sampled issues that are closed. Unknown gives half. */
export function closeRatePoints(closeRate: number | null): number {
  if (!known(closeRate)) return 4;
  return Math.round(clamp(closeRate, 0, 100) * 0.08);
}

/** Max 20: responsiveness (12) plus close rate (8). */
export function issuePoints(percentUnanswered: number | null, closeRate: number | null): number {
  return responsivenessPoints(percentUnanswered) + closeRatePoints(closeRate);
}

const FORK_POINTS = [0, 4, 7, 10] as const;

/** Max 10. */
export function forkPoints(activeForkCount: number): number {
  return FORK_POINTS[Math.min(wholeNonNegative(activeForkCount), 3)] ?? 10;
}

export function backlogPoints(backlog: number): number {
  const n = wholeNonNegative(backlog);
  if (n === 0) return 15;
  if (n <= 3) return 10;
  if (n <= 10) return 5;
  return 0;
}

/** Max 10: passing 10, unknown 5, failing 0. */
export function ciPoints(ci: CiStatus): number {
  return ci === "passing" ? 10 : ci === "unknown" ? 5 : 0;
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
    activity: activityPoints(inputs.daysSinceLastActivity),
    issues: issuePoints(inputs.percentUnansweredIssues, inputs.issueCloseRate),
    forks: forkPoints(inputs.activeForkCount),
    license: inputs.hasLicense ? 10 : 0,
    noBacklog: backlogPoints(inputs.backlog),
    notArchived: inputs.archived ? 0 : 10,
    ci: ciPoints(inputs.ciStatus),
  };
  const score = Object.values(breakdown).reduce((sum, points) => sum + points, 0);
  return { score, label: status ? revivalLabel(score, status) : labelFor(score), breakdown };
}
