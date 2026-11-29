import { formatRepoUrl, type RepoRef } from "./repoUrl";
import type { GitHubCommit, GitHubFork, GitHubIssue, GitHubRepo, VitalSigns } from "./schemas";
import { revivalScore } from "./score";

export const COMMIT_LIMIT = 100;
export const ISSUE_LIMIT = 30;
export const FORK_LIMIT = 5;
export const README_LIMIT = 6000;
export const ISSUE_TITLE_LIMIT = 15;
export const YEARS = 5;

const DAY_MS = 86_400_000;
const ACTIVE_FORK_DAYS = 365;

/** Validated GitHub data for one repo, already trimmed to the sample sizes. */
export type RepoSnapshot = {
  repo: GitHubRepo;
  commits: GitHubCommit[];
  issues: GitHubIssue[];
  forks: GitHubFork[];
  readme: { text: string; truncated: boolean } | null;
};

/** Drop pull requests and keep the most recent issues. Input is newest first. */
export function selectIssues(items: GitHubIssue[]): GitHubIssue[] {
  return items.filter((i) => i.pull_request === undefined).slice(0, ISSUE_LIMIT);
}

/** Keep the most recently pushed forks. Forks with no push date sort last. */
export function selectForks(forks: GitHubFork[]): GitHubFork[] {
  const time = (f: GitHubFork) => (f.pushed_at ? Date.parse(f.pushed_at) : -Infinity);
  return [...forks].sort((a, b) => time(b) - time(a)).slice(0, FORK_LIMIT);
}

export function truncateReadme(text: string): { text: string; truncated: boolean } {
  return text.length > README_LIMIT
    ? { text: text.slice(0, README_LIMIT), truncated: true }
    : { text, truncated: false };
}

export function commitDate(c: GitHubCommit): Date | null {
  const iso = c.commit.committer?.date ?? c.commit.author?.date;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Commit counts for the 5 UTC calendar years ending with the year of `now`, ascending. */
export function commitsPerYear(dates: Date[], now: Date): { year: number; commits: number }[] {
  const lastYear = now.getUTCFullYear();
  const firstYear = lastYear - (YEARS - 1);
  const counts = new Map<number, number>();
  for (const d of dates) {
    const y = d.getUTCFullYear();
    if (y >= firstYear && y <= lastYear) counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  return Array.from({ length: YEARS }, (_, i) => {
    const year = firstYear + i;
    return { year, commits: counts.get(year) ?? 0 };
  });
}

export function percentUnanswered(issues: GitHubIssue[]): number | null {
  if (issues.length === 0) return null;
  const unanswered = issues.filter((i) => i.comments === 0).length;
  return (unanswered / issues.length) * 100;
}

/** Forks pushed within the last 365 days, most recent first. */
export function activeForkList(forks: GitHubFork[], now: Date): VitalSigns["activeForks"] {
  const cutoff = now.getTime() - ACTIVE_FORK_DAYS * DAY_MS;
  return forks
    .flatMap((f) => (f.pushed_at != null && Date.parse(f.pushed_at) >= cutoff ? [{ fullName: f.full_name, pushedAt: f.pushed_at }] : []))
    .sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt))
    .map((f) => ({ ...f, url: `https://github.com/${f.fullName}` }));
}

export function countActiveForks(forks: GitHubFork[], now: Date): number {
  return activeForkList(forks, now).length;
}

export function computeVitalSigns(ref: RepoRef, snap: RepoSnapshot, now: Date): VitalSigns {
  const dates = snap.commits.map(commitDate).filter((d): d is Date => d !== null);
  const last = dates.reduce<Date | null>((max, d) => (max === null || d > max ? d : max), null);
  const daysSinceLastCommit =
    last === null ? null : Math.max(0, Math.floor((now.getTime() - last.getTime()) / DAY_MS));

  const percentUnansweredIssues = percentUnanswered(snap.issues);
  const activeForks = activeForkList(snap.forks, now);
  const activeForkCount = activeForks.length;
  const hasLicense = snap.repo.license !== null;
  const archived = snap.repo.archived;

  return {
    owner: ref.owner,
    repo: ref.repo,
    url: formatRepoUrl(ref.owner, ref.repo),
    fetchedAt: now.toISOString(),
    metadata: {
      stars: snap.repo.stargazers_count,
      forks: snap.repo.forks_count,
      openIssuesAndPullRequests: snap.repo.open_issues_count,
      defaultBranch: snap.repo.default_branch,
      createdAt: snap.repo.created_at,
      pushedAt: snap.repo.pushed_at,
      license: snap.repo.license && { spdxId: snap.repo.license.spdx_id, name: snap.repo.license.name },
      description: snap.repo.description,
    },
    recentIssueTitles: snap.issues.slice(0, ISSUE_TITLE_LIMIT).map((i) => i.title),
    lastCommitDate: last === null ? null : last.toISOString(),
    daysSinceLastCommit,
    commitsPerYear: commitsPerYear(dates, now),
    percentUnansweredIssues,
    archived,
    hasLicense,
    activeForkCount,
    activeForks,
    samples: {
      commits: snap.commits.length,
      commitLimitReached: snap.commits.length >= COMMIT_LIMIT,
      issues: snap.issues.length,
      forks: snap.forks.length,
    },
    readme: snap.readme,
    revival: revivalScore({ daysSinceLastCommit, percentUnansweredIssues, activeForkCount, hasLicense, archived }),
  };
}
