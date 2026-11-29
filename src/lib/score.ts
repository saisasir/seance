import type { RevivalLabel } from "./schemas";

export type ScoreInputs = {
  daysSinceLastCommit: number | null;
  percentUnansweredIssues: number | null;
  activeForkCount: number;
  hasLicense: boolean;
  archived: boolean;
};

export type ScoreBreakdown = {
  recency: number;
  issues: number;
  forks: number;
  license: number;
  notArchived: number;
};

export type RevivalScore = { score: number; label: RevivalLabel; breakdown: ScoreBreakdown };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function recencyPoints(days: number | null): number {
  if (days === null || Number.isNaN(days)) return 0; // Unknown recency earns nothing.
  const d = Math.max(0, days);
  if (d <= 180) return 40;
  if (d <= 365) return 30;
  if (d <= 730) return 20;
  if (d <= 1460) return 10;
  return 0;
}

export function issuePoints(percentUnanswered: number | null): number {
  if (percentUnanswered === null || Number.isNaN(percentUnanswered)) return 10;
  return Math.round((100 - clamp(percentUnanswered, 0, 100)) * 0.2);
}

export function forkPoints(activeForkCount: number): number {
  const n = Number.isFinite(activeForkCount) ? Math.max(0, Math.floor(activeForkCount)) : 0;
  return Math.min(n, 3) * 5;
}

export function labelFor(score: number): RevivalLabel {
  if (score >= 70) return "Easy to revive";
  if (score >= 40) return "Hard but possible";
  return "Let it rest";
}

export function revivalScore(inputs: ScoreInputs): RevivalScore {
  const breakdown: ScoreBreakdown = {
    recency: recencyPoints(inputs.daysSinceLastCommit),
    issues: issuePoints(inputs.percentUnansweredIssues),
    forks: forkPoints(inputs.activeForkCount),
    license: inputs.hasLicense ? 10 : 0,
    notArchived: inputs.archived ? 0 : 15,
  };
  const score =
    breakdown.recency + breakdown.issues + breakdown.forks + breakdown.license + breakdown.notArchived;
  return { score, label: labelFor(score), breakdown };
}
