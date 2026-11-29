import { detectReadmeSignal, readmeMovedTo } from "./readmeSignal";
import { formatRepoUrl, repoKey, type RepoRef } from "./repoUrl";
import type { GitHubCommit, GitHubFork, GitHubIssue, GitHubPull, GitHubRepo, VitalSigns } from "./schemas";
import { revivalScore } from "./score";
import { classifyStatus } from "./status";

export const COMMIT_LIMIT = 100;
export const ISSUE_LIMIT = 30;
export const PULL_LIMIT = 100;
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
  /** Open pull requests, oldest first, at most 100. */
  pulls: GitHubPull[];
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

/**
 * A commit by a bot: the linked GitHub account has type "Bot" or a login ending in "[bot]".
 * Without a linked account, the git author name is checked instead.
 * Dependency-bump messages need no separate rule: any commit a bot made is already a bot commit.
 */
export function isBotCommit(c: GitHubCommit): boolean {
  if (c.author?.type === "Bot") return true;
  const login = c.author?.login ?? c.commit.author?.name ?? "";
  return /\[bot\]$/i.test(login.trim());
}

/** Dates of commits made by humans. */
export function realCommitDates(commits: GitHubCommit[]): Date[] {
  return commits.filter((c) => !isBotCommit(c)).flatMap((c) => commitDate(c) ?? []);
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

const daysBetween = (earlier: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - earlier.getTime()) / DAY_MS));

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

const link = (fullName: string) => ({ fullName, url: `https://github.com/${fullName}` });

function splitFullName(fullName: string): RepoRef {
  const [owner = "", repo = ""] = fullName.split("/");
  return { owner, repo };
}

export function backlogFrom(repo: GitHubRepo, pulls: GitHubPull[], now: Date): VitalSigns["backlog"] {
  const oldest = pulls.reduce<number | null>((min, p) => {
    const t = Date.parse(p.created_at);
    return min === null || t < min ? t : min;
  }, null);
  return {
    openIssues: Math.max(0, repo.open_issues_count - pulls.length),
    openPullRequests: pulls.length,
    pullRequestLimitReached: pulls.length >= PULL_LIMIT,
    daysSinceOldestOpenPullRequest: oldest === null ? null : daysBetween(new Date(oldest), now),
  };
}

/**
 * `requested` is the name the user asked for. The canonical name comes from GitHub's full_name,
 * which differs after a rename or a transfer.
 */
export function computeVitalSigns(requested: RepoRef, snap: RepoSnapshot, now: Date): VitalSigns {
  const canonical = splitFullName(snap.repo.full_name);
  const dates = realCommitDates(snap.commits);
  const last = dates.reduce<Date | null>((max, d) => (max === null || d > max ? d : max), null);
  const daysSinceLastRealCommit = last === null ? null : daysBetween(last, now);

  const percentUnansweredIssues = percentUnanswered(snap.issues);
  const activeForks = activeForkList(snap.forks, now);
  const activeForkCount = activeForks.length;
  const hasLicense = snap.repo.license !== null;
  const archived = snap.repo.archived;
  const backlog = backlogFrom(snap.repo, snap.pulls, now);

  const readmeText = snap.readme?.text ?? "";
  const readmeSignal = detectReadmeSignal(readmeText);
  const moved = readmeSignal === "moved" ? readmeMovedTo(readmeText, canonical) : null;
  const movedTo = moved ? link(`${moved.owner}/${moved.repo}`) : null;

  const { status, reasons } = classifyStatus({
    daysSinceLastRealCommit,
    openIssueCount: backlog.openIssues,
    percentUnansweredIssues,
    issuesSampled: snap.issues.length,
    openPullRequestCount: backlog.openPullRequests,
    daysSinceOldestOpenPullRequest: backlog.daysSinceOldestOpenPullRequest,
    archived,
    readmeSignal,
    movedTo: movedTo?.fullName ?? null,
    stars: snap.repo.stargazers_count,
    forks: snap.repo.forks_count,
  });

  const forkOf =
    snap.repo.fork && snap.repo.parent
      ? { parent: link(snap.repo.parent.full_name), source: link((snap.repo.source ?? snap.repo.parent).full_name) }
      : null;

  return {
    owner: canonical.owner,
    repo: canonical.repo,
    url: formatRepoUrl(canonical.owner, canonical.repo),
    fetchedAt: now.toISOString(),
    renamedFrom: repoKey(requested) === repoKey(canonical) ? null : `${requested.owner}/${requested.repo}`,
    forkOf,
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
    lastRealCommitDate: last === null ? null : last.toISOString(),
    daysSinceLastRealCommit,
    commitsPerYear: commitsPerYear(dates, now),
    percentUnansweredIssues,
    archived,
    hasLicense,
    activeForkCount,
    activeForks,
    backlog,
    readmeSignal,
    movedTo,
    status,
    statusReasons: reasons,
    samples: {
      commits: snap.commits.length,
      commitLimitReached: snap.commits.length >= COMMIT_LIMIT,
      botCommits: snap.commits.filter(isBotCommit).length,
      issues: snap.issues.length,
      forks: snap.forks.length,
    },
    readme: snap.readme,
    revival: revivalScore(
      {
        daysSinceLastRealCommit,
        percentUnansweredIssues,
        activeForkCount,
        hasLicense,
        archived,
        backlog: snap.repo.open_issues_count,
      },
      status,
    ),
  };
}
