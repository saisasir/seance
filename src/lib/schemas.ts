import { z } from "zod";
import { README_SIGNALS } from "./readmeSignal";
import { STATUSES } from "./status";

const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

/** "owner/repo" using only characters that are safe in a URL path. Names can come from strangers. */
export const repoFullName = z
  .string()
  .regex(/^[\w.-]{1,100}\/[\w.-]{1,100}$/)
  .refine((s) => s.split("/").every((part) => !/^\.+$/.test(part)), "must not be a dot segment");

export const gitHubRepoUrl = z.string().regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/);

// ---- GitHub responses. Zod strips fields we don't use. ----

export const gitHubRepoSchema = z.object({
  /** The canonical name. After a rename or transfer it differs from the name that was requested. */
  full_name: repoFullName,
  stargazers_count: count,
  forks_count: count,
  open_issues_count: count,
  archived: z.boolean(),
  fork: z.boolean(),
  /** Present only when `fork` is true: the repo it was forked from, and the root of the fork network. */
  parent: z.object({ full_name: repoFullName }).optional(),
  source: z.object({ full_name: repoFullName }).optional(),
  license: z.object({ spdx_id: z.string().nullable(), name: z.string() }).nullable(),
  default_branch: z.string().min(1),
  created_at: isoDate,
  pushed_at: isoDate.nullable(),
  description: z.string().nullable(),
});
export type GitHubRepo = z.infer<typeof gitHubRepoSchema>;

const gitActor = z.object({ date: isoDate.optional(), name: z.string().optional() }).nullable();

export const gitHubCommitsSchema = z.array(
  z.object({
    /** The linked GitHub account. Null when the commit email matches no account. */
    author: z.object({ login: z.string(), type: z.string() }).nullable().optional(),
    commit: z.object({ author: gitActor, committer: gitActor }),
  }),
);
export type GitHubCommit = z.infer<typeof gitHubCommitsSchema>[number];

export const gitHubIssuesSchema = z.array(
  z.object({ title: z.string(), comments: count, pull_request: z.unknown().optional() }),
);
export type GitHubIssue = z.infer<typeof gitHubIssuesSchema>[number];

export const gitHubPullsSchema = z.array(z.object({ created_at: isoDate }));
export type GitHubPull = z.infer<typeof gitHubPullsSchema>[number];

export const gitHubForksSchema = z.array(z.object({ full_name: repoFullName, pushed_at: isoDate.nullish() }));
export type GitHubFork = z.infer<typeof gitHubForksSchema>[number];

export const gitHubReadmeSchema = z.string();

export const gitHubSearchSchema = z.object({
  items: z.array(
    z.object({
      full_name: repoFullName,
      name: z.string(),
      html_url: gitHubRepoUrl,
      stargazers_count: count,
      archived: z.boolean(),
      fork: z.boolean(),
      private: z.boolean(),
    }),
  ),
});
export type GitHubSearchItem = z.infer<typeof gitHubSearchSchema>["items"][number];

// ---- API request ----

export const vitalsRequestSchema = z.object({ url: z.string().max(10_000) });

// ---- API response ----

export const REVIVAL_LABELS = ["Easy to revive", "Hard but possible", "Let it rest", "Complete, resting peacefully"] as const;

const points = (max: number) => z.number().int().min(0).max(max);
const repoLink = z.object({ fullName: repoFullName, url: gitHubRepoUrl });

export const vitalSignsSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  url: gitHubRepoUrl,
  fetchedAt: isoDate,
  /** The name that was asked for, when GitHub redirected it to a new name. */
  renamedFrom: repoFullName.nullable(),
  forkOf: z.object({ parent: repoLink, source: repoLink }).nullable(),
  metadata: z.object({
    stars: count,
    forks: count,
    openIssuesAndPullRequests: count,
    defaultBranch: z.string(),
    createdAt: isoDate,
    pushedAt: isoDate.nullable(),
    license: z.object({ spdxId: z.string().nullable(), name: z.string() }).nullable(),
    description: z.string().nullable(),
  }),
  recentIssueTitles: z.array(z.string()).max(15),
  /** Bot commits are ignored for these and for commitsPerYear. */
  lastRealCommitDate: isoDate.nullable(),
  daysSinceLastRealCommit: count.nullable(),
  commitsPerYear: z.array(z.object({ year: z.number().int(), commits: count })).length(5),
  percentUnansweredIssues: z.number().min(0).max(100).nullable(),
  archived: z.boolean(),
  hasLicense: z.boolean(),
  activeForkCount: count.max(5),
  activeForks: z.array(repoLink.extend({ pushedAt: isoDate })).max(5),
  backlog: z.object({
    /** open_issues_count minus the open pull requests. An upper bound when pullRequestLimitReached. */
    openIssues: count,
    openPullRequests: count.max(100),
    pullRequestLimitReached: z.boolean(),
    daysSinceOldestOpenPullRequest: count.nullable(),
  }),
  readmeSignal: z.enum(README_SIGNALS),
  movedTo: repoLink.nullable(),
  status: z.enum(STATUSES),
  statusReasons: z.array(z.string().min(1)).min(1).max(8),
  samples: z.object({
    commits: count.max(100),
    commitLimitReached: z.boolean(),
    botCommits: count.max(100),
    issues: count.max(30),
    forks: count.max(5),
  }),
  readme: z.object({ text: z.string().max(6000), truncated: z.boolean() }).nullable(),
  revival: z.object({
    score: points(100),
    label: z.enum(REVIVAL_LABELS),
    breakdown: z.object({
      recency: points(25),
      issues: points(20),
      forks: points(15),
      license: points(10),
      noBacklog: points(15),
      notArchived: points(15),
    }),
  }),
});
export type VitalSigns = z.infer<typeof vitalSignsSchema>;
export type RevivalLabel = (typeof REVIVAL_LABELS)[number];
