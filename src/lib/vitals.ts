import { detectReadmeSignal, readmeMovedTo } from "./readmeSignal";
import { formatRepoUrl, repoKey, type RepoRef } from "./repoUrl";
import type {
  GitHubClosedPull,
  GitHubCommit,
  GitHubFork,
  GitHubIssue,
  GitHubPull,
  GitHubRelease,
  GitHubRepo,
  GitHubWorkflowRun,
  OptionalSignal,
  VitalSigns,
} from "./schemas";
import { revivalScore } from "./score";
import { classifyStatus, type CiStatus, type CommitTrend } from "./status";

export const COMMIT_LIMIT = 100;
export const ISSUE_LIMIT = 30;
export const PULL_LIMIT = 100;
export const FORK_LIMIT = 5;
export const README_LIMIT = 6000;
export const ISSUE_TITLE_LIMIT = 15;
export const YEARS = 5;

const DAY_MS = 86_400_000;
const ACTIVE_FORK_DAYS = 365;

export const CLOSED_PULL_LIMIT = 30;
export const CI_RUN_LIMIT = 5;

/** Validated GitHub data for one repo, already trimmed to the sample sizes. */
export type RepoSnapshot = {
  repo: GitHubRepo;
  commits: GitHubCommit[];
  issues: GitHubIssue[];
  /** Open pull requests, oldest first, at most 100. */
  pulls: GitHubPull[];
  forks: GitHubFork[];
  readme: { text: string; truncated: boolean } | null;
  /** The latest published full release. Null when there is none, or when GitHub did not answer (see `unavailable`). */
  release: GitHubRelease | null;
  /** The most recently updated closed pull requests, merged or not, at most 30. Empty when unavailable. */
  closedPulls: GitHubClosedPull[];
  /** The latest completed workflow runs on the default branch, newest first, at most 5. Empty when unavailable. */
  ciRuns: GitHubWorkflowRun[];
  /** Optional requests GitHub did not answer. "No releases" (404) is a fact and is not listed. */
  unavailable: OptionalSignal[];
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

const parseDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

// ---- signal-depth: derived signals ----

const MIN_ISSUES_FOR_CLOSE_RATE = 5;
const TREND_MIN_COMMITS = 3;
const GROWING = 1.25;
const DECLINING = 0.75;
const YEAR_DAYS = 365;

/** Closed sampled issues as a share of sampled issues. Null with fewer than 5, or when GitHub left out a state. */
export function issueCloseRate(issues: GitHubIssue[]): number | null {
  if (issues.length < MIN_ISSUES_FOR_CLOSE_RATE || issues.some((i) => i.state === undefined)) return null;
  return (issues.filter((i) => i.state === "closed").length / issues.length) * 100;
}

/** A GitHub account that is a bot: type "Bot", or a login ending in "[bot]". */
export function isBotUser(user: { login: string; type: string } | null | undefined): boolean {
  if (!user) return false;
  return user.type === "Bot" || /\[bot\]$/i.test(user.login.trim());
}

/**
 * The latest merge of a pull request opened by a human. Bot pull requests (dependency bumps) do not count,
 * so automated merges cannot make a repository look alive. A pull request with no known author counts.
 */
export function lastHumanMerge(pulls: GitHubClosedPull[]): Date | null {
  return pulls.reduce<Date | null>((latest, p) => {
    if (isBotUser(p.user)) return latest;
    const d = parseDate(p.merged_at);
    return d !== null && (latest === null || d > latest) ? d : latest;
  }, null);
}

/** The commit author's identity: the GitHub login, or the git author name when there is no linked account. */
const authorKey = (c: GitHubCommit): string | null =>
  (c.author?.login ?? c.commit.author?.name ?? "").trim().toLowerCase() || null;

/**
 * Distinct human commit authors per UTC year, for the same 5 years as commitsPerYear. Counts only, no names.
 * Read from the commit sample that is already fetched (.kiro/specs/timeline-history).
 */
export function authorsPerYear(commits: GitHubCommit[], now: Date): { year: number; authors: number }[] {
  const lastYear = now.getUTCFullYear();
  const firstYear = lastYear - (YEARS - 1);
  const people = new Map<number, Set<string>>();
  for (const c of commits) {
    if (isBotCommit(c)) continue;
    const d = commitDate(c);
    const key = authorKey(c);
    if (d === null || key === null) continue;
    const y = d.getUTCFullYear();
    if (y < firstYear || y > lastYear) continue;
    const set = people.get(y) ?? new Set<string>();
    set.add(key);
    people.set(y, set);
  }
  return Array.from({ length: YEARS }, (_, i) => ({ year: firstYear + i, authors: people.get(firstYear + i)?.size ?? 0 }));
}/** Distinct human commit authors within the last 365 days of the sample. */
export function distinctContributors(commits: GitHubCommit[], now: Date): number {
  const people = new Set<string>();
  for (const c of commits) {
    if (isBotCommit(c)) continue;
    const d = commitDate(c);
    const key = authorKey(c);
    if (d !== null && key !== null && daysBetween(d, now) <= YEAR_DAYS) people.add(key);
  }
  return people.size;
}

/**
 * Human commits in the last 12 months against the 12 months before, from the sample.
 * Unknown when the sample is full and does not reach back 24 months (the earlier window is cut short),
 * or when both windows together hold fewer than 3 human commits.
 */
export function commitTrendFrom(commits: GitHubCommit[], now: Date): CommitTrend {
  const all = commits.flatMap((c) => commitDate(c) ?? []);
  const oldest = all.reduce<Date | null>((min, d) => (min === null || d < min ? d : min), null);
  if (commits.length >= COMMIT_LIMIT && oldest !== null && daysBetween(oldest, now) < 2 * YEAR_DAYS) return "unknown";

  let last = 0;
  let previous = 0;
  for (const d of realCommitDates(commits)) {
    const days = daysBetween(d, now);
    if (days <= YEAR_DAYS) last += 1;
    else if (days <= 2 * YEAR_DAYS) previous += 1;
  }
  if (last + previous < TREND_MIN_COMMITS) return "unknown";
  if (last >= previous * GROWING) return "growing";
  if (last <= previous * DECLINING) return "declining";
  return "steady";
}

const FAILED_CONCLUSIONS = new Set(["failure", "timed_out", "startup_failure"]);

/**
 * CI on the default branch. Only runs that passed or failed count. Cancelled, skipped, and neutral runs say
 * nothing about the code, so cancelling a job cannot make CI look broken.
 * Passing: the latest such run succeeded. Failing: the latest two both failed. Otherwise unknown.
 */
export function ciStatusFrom(runs: GitHubWorkflowRun[], now: Date): { ciStatus: CiStatus; daysSinceLatestCiRun: number | null } {
  const decisive = runs
    .filter((r) => r.conclusion === "success" || FAILED_CONCLUSIONS.has(r.conclusion ?? ""))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const [latest, before] = decisive;
  if (!latest) return { ciStatus: "unknown", daysSinceLatestCiRun: null };
  const daysSinceLatestCiRun = daysBetween(new Date(latest.created_at), now);
  if (latest.conclusion === "success") return { ciStatus: "passing", daysSinceLatestCiRun };
  if (before && FAILED_CONCLUSIONS.has(before.conclusion ?? "")) return { ciStatus: "failing", daysSinceLatestCiRun };
  return { ciStatus: "unknown", daysSinceLatestCiRun };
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

  const releaseDate = parseDate(snap.release?.published_at);
  const daysSinceLastRelease = releaseDate === null ? null : daysBetween(releaseDate, now);
  const mergeDate = lastHumanMerge(snap.closedPulls);
  const daysSinceLastMergedPullRequest = mergeDate === null ? null : daysBetween(mergeDate, now);
  const { ciStatus, daysSinceLatestCiRun } = ciStatusFrom(snap.ciRuns, now);
  const distinctContributors12m = distinctContributors(snap.commits, now);
  const commitTrend = commitTrendFrom(snap.commits, now);
  const closeRate = issueCloseRate(snap.issues);
  const commitLimitReached = snap.commits.length >= COMMIT_LIMIT;

  const classified = classifyStatus({
    daysSinceLastRealCommit,
    daysSinceLastRelease,
    daysSinceLastMergedPullRequest,
    openIssueCount: backlog.openIssues,
    percentUnansweredIssues,
    issuesSampled: snap.issues.length,
    openPullRequestCount: backlog.openPullRequests,
    daysSinceOldestOpenPullRequest: backlog.daysSinceOldestOpenPullRequest,
    archived,
    readmeSignal,
    movedTo: movedTo?.fullName ?? null,
    ciStatus,
    daysSinceLatestCiRun,
    commitTrend,
    distinctContributors12m,
    issueCloseRate: closeRate,
    hasLicense,
    sampleLimitHit: commitLimitReached || snap.issues.length >= ISSUE_LIMIT || backlog.pullRequestLimitReached,
    unavailableSignals: snap.unavailable,
    stars: snap.repo.stargazers_count,
    forks: snap.repo.forks_count,
  });
  const { status, reasons } = classified;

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
    authorsPerYear: authorsPerYear(snap.commits, now),
    percentUnansweredIssues,
    archived,
    hasLicense,
    activeForkCount,
    activeForks,
    backlog,
    readmeSignal,
    movedTo,
    lastReleaseDate: releaseDate === null ? null : releaseDate.toISOString(),
    daysSinceLastRelease,
    lastMergedPullRequestDate: mergeDate === null ? null : mergeDate.toISOString(),
    daysSinceLastMergedPullRequest,
    ciStatus,
    distinctContributors12m,
    commitTrend,
    issueCloseRate: closeRate,
    activitySource: classified.activitySource,
    daysSinceLastActivity: classified.daysSinceLastActivity,
    unavailableSignals: [...snap.unavailable],
    status,
    statusReasons: reasons,
    statusEvidence: classified.evidence,
    evidenceStrength: classified.evidenceStrength,
    evidenceNote: classified.evidenceNote,
    samples: {
      commits: snap.commits.length,
      commitLimitReached,
      botCommits: snap.commits.filter(isBotCommit).length,
      issues: snap.issues.length,
      forks: snap.forks.length,
      closedPullRequests: Math.min(snap.closedPulls.length, CLOSED_PULL_LIMIT),
    },
    readme: snap.readme,
    revival: revivalScore(
      {
        daysSinceLastActivity: classified.daysSinceLastActivity,
        percentUnansweredIssues,
        issueCloseRate: closeRate,
        activeForkCount,
        hasLicense,
        archived,
        backlog: snap.repo.open_issues_count,
        ciStatus,
      },
      status,
    ),
  };
}
