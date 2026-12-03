import { z } from "zod";
import { README_SIGNALS } from "./readmeSignal";
import {
  ACTIVITY_SOURCES,
  CI_STATUSES,
  COMMIT_TRENDS,
  EVIDENCE_DIRECTIONS,
  EVIDENCE_SIGNALS,
  EVIDENCE_STRENGTHS,
  STATUSES,
} from "./status";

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
  z.object({
    title: z.string(),
    comments: count,
    pull_request: z.unknown().optional(),
    /** Always sent by GitHub. Optional so a missing value reads as "unknown", never as open or closed. */
    state: z.enum(["open", "closed"]).optional(),
  }),
);
export type GitHubIssue = z.infer<typeof gitHubIssuesSchema>[number];

export const gitHubPullsSchema = z.array(z.object({ created_at: isoDate }));
export type GitHubPull = z.infer<typeof gitHubPullsSchema>[number];

// ---- Optional signals (signal-depth). A failure gives null and never fails the report. ----

/** The optional GitHub requests. A name in VitalSigns.unavailableSignals means GitHub did not answer that one. */
export const OPTIONAL_SIGNALS = ["release", "mergedPulls", "ci"] as const;
export type OptionalSignal = (typeof OPTIONAL_SIGNALS)[number];

/**
 * GET /releases/latest. published_at is when the release was published. GitHub documents created_at as the
 * date of the commit the release points to, so it is not used.
 */
export const gitHubReleaseSchema = z.object({ published_at: isoDate.nullish() });
export type GitHubRelease = z.infer<typeof gitHubReleaseSchema>;
/**
 * GET /releases?per_page=100 (.kiro/specs/timeline-history). Zod strips every field not listed. A release with no
 * published_at is a draft or unpublished, and the builder leaves it out.
 */
export const gitHubReleaseListSchema = z.array(
  z.object({
    tag_name: z.string().min(1),
    name: z.string().nullish(),
    published_at: isoDate.nullish(),
    prerelease: z.boolean().optional(),
    draft: z.boolean().optional(),
  }),
);
export type GitHubReleaseListItem = z.infer<typeof gitHubReleaseListSchema>[number];

const gitHubUser = z.object({ login: z.string(), type: z.string() }).nullish();

/** GET /pulls?state=closed. merged_at is null for pull requests closed without merging. */
export const gitHubClosedPullsSchema = z.array(z.object({ merged_at: isoDate.nullish(), user: gitHubUser }));
export type GitHubClosedPull = z.infer<typeof gitHubClosedPullsSchema>[number];

/** GET /actions/runs. Only the fields the CI signal reads. */
export const gitHubWorkflowRunsSchema = z.object({
  total_count: count,
  workflow_runs: z.array(
    z.object({
      status: z.string().nullish(),
      conclusion: z.string().nullish(),
      head_branch: z.string().nullish(),
      created_at: isoDate,
    }),
  ),
});
export type GitHubWorkflowRun = z.infer<typeof gitHubWorkflowRunsSchema>["workflow_runs"][number];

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

// ---- Alternatives comparison (.kiro/specs/alternatives-comparison). Only the fields the comparison shows. ----

/** GET /repos/{owner}/{repo} for a verified alternative. */
export const gitHubAlternativeRepoSchema = z.object({
  full_name: repoFullName,
  stargazers_count: count,
  forks_count: count,
  open_issues_count: count,
  archived: z.boolean(),
  license: z.object({ spdx_id: z.string().nullable(), name: z.string() }).nullable(),
  language: z.string().nullable().optional(),
  pushed_at: isoDate.nullable(),
});
export type GitHubAlternativeRepo = z.infer<typeof gitHubAlternativeRepoSchema>;

/** GET /repos/{owner}/{repo}/releases/latest. */
export const gitHubAlternativeReleaseSchema = z.object({
  published_at: isoDate.nullish(),
  tag_name: z.string().max(200).nullish(),
});
export type GitHubAlternativeRelease = z.infer<typeof gitHubAlternativeReleaseSchema>;

// ---- Community fixes (.kiro/specs/community-fixes). Zod strips patches and every field not listed. ----

/** GET /pulls?state=open&sort=updated. Recently updated open pull requests. */
export const gitHubOpenPullsSchema = z.array(
  z.object({
    number: z.number().int().positive(),
    title: z.string(),
    user: gitHubUser,
    draft: z.boolean().optional(),
    created_at: isoDate,
    updated_at: isoDate,
  }),
);
export type GitHubOpenPull = z.infer<typeof gitHubOpenPullsSchema>[number];

const changedFile = z.object({
  filename: z.string().min(1),
  additions: count,
  deletions: count,
});
export type GitHubChangedFile = z.infer<typeof changedFile>;

/** GET /pulls/{number}/files. */
export const gitHubPullFilesSchema = z.array(changedFile);

/** GET /compare/{base}...{head}. Only the fields the community section reads. */
export const gitHubCompareSchema = z.object({
  status: z.string(),
  ahead_by: count,
  /** Commits the fork lacks from upstream. Optional: a missing value reads as unknown, never as 0. */
  behind_by: count.optional(),
  total_commits: count,
  commits: z.array(
    z.object({
      sha: z.string().min(1),
      author: z.object({ login: z.string(), type: z.string() }).nullable().optional(),
      commit: z.object({
        message: z.string(),
        author: z.object({ name: z.string().optional(), date: isoDate.optional() }).nullable(),
      }),
    }),
  ),
  files: z.array(changedFile).optional(),
});
export type GitHubCompare = z.infer<typeof gitHubCompareSchema>;

// ---- Ecosystem record (.kiro/specs/ecosystem-record). Zod strips every field not listed. ----
// deps.dev answers in proto3 JSON, which leaves out empty lists and false booleans. A missing field therefore means
// "empty" or "false" when the request answered, and the builder reads it that way. Nothing is read from a failed request.

/** GET /v3/projects/{id}. Only the Scorecard is read. */
export const depsDevProjectSchema = z.object({
  scorecard: z
    .object({
      date: z.string().optional(),
      overallScore: z.number().optional(),
      checks: z.array(z.object({ name: z.string(), score: z.number() })).optional(),
    })
    .nullish(),
});
export type DepsDevProject = z.infer<typeof depsDevProjectSchema>;

/** GET /v3/projects/{id}:packageversions. The package versions built from the repository. */
export const depsDevProjectVersionsSchema = z.object({
  versions: z.array(z.object({ versionKey: z.object({ system: z.string(), name: z.string(), version: z.string() }) })).optional(),
});
export type DepsDevProjectVersions = z.infer<typeof depsDevProjectVersionsSchema>;

/** GET /v3/systems/{system}/packages/{name}. */
export const depsDevPackageSchema = z.object({
  versions: z
    .array(
      z.object({
        versionKey: z.object({ version: z.string() }),
        publishedAt: z.string().optional(),
        isDefault: z.boolean().optional(),
        isDeprecated: z.boolean().optional(),
        deprecatedReason: z.string().optional(),
      }),
    )
    .optional(),
});
export type DepsDevPackage = z.infer<typeof depsDevPackageSchema>;

/** GET /v3/systems/{system}/packages/{name}/versions/{version}. */
export const depsDevVersionSchema = z.object({
  publishedAt: z.string().optional(),
  isDeprecated: z.boolean().optional(),
  deprecatedReason: z.string().optional(),
  licenses: z.array(z.string()).optional(),
  advisoryKeys: z.array(z.object({ id: z.string() })).optional(),
  /** The projects deps.dev relates to this version. The dependency check-up reads the SOURCE_REPO on GitHub. */
  relatedProjects: z
    .array(z.object({ projectKey: z.object({ id: z.string() }), relationType: z.string().optional(), relationProvenance: z.string().optional() }))
    .optional(),
});
export type DepsDevVersion = z.infer<typeof depsDevVersionSchema>;

/** GET /v3/advisories/{id}. */
export const depsDevAdvisorySchema = z.object({
  title: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  cvss3Score: z.number().optional(),
});
export type DepsDevAdvisory = z.infer<typeof depsDevAdvisorySchema>;

/** GET api.npmjs.org/downloads/point/last-week/{name}. */
export const npmDownloadsSchema = z.object({ downloads: z.number().int().nonnegative() });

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
  /**
   * Distinct human commit authors per year of the commit sample, counts only (timeline-history). Optional so reports
   * saved before this field existed stay valid: absent reads as unknown.
   */
  authorsPerYear: z.array(z.object({ year: z.number().int(), authors: count })).length(5).optional(),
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
  // ---- signal-depth ----
  /** When the latest full release was published. Null when there is none, or it is unavailable. */
  lastReleaseDate: isoDate.nullable(),
  daysSinceLastRelease: count.nullable(),
  /** The latest merge of a pull request opened by a human, among the 30 most recently updated closed ones. */
  lastMergedPullRequestDate: isoDate.nullable(),
  daysSinceLastMergedPullRequest: count.nullable(),
  /** "failing" only when the two latest finished runs on the default branch both failed. */
  ciStatus: z.enum(CI_STATUSES),
  /** Distinct human commit authors in the last 365 days, within the commit sample. */
  distinctContributors12m: count.nullable(),
  commitTrend: z.enum(COMMIT_TRENDS),
  /** Closed sampled issues as a share of sampled issues. Null with fewer than 5 sampled. */
  issueCloseRate: z.number().min(0).max(100).nullable(),
  /** Which signal gave the freshest activity, and how long ago. */
  activitySource: z.enum(ACTIVITY_SOURCES),
  daysSinceLastActivity: count.nullable(),
  /** Optional requests GitHub did not answer. Their signals are unknown. */
  unavailableSignals: z.array(z.enum(OPTIONAL_SIGNALS)).max(OPTIONAL_SIGNALS.length),
  status: z.enum(STATUSES),
  statusReasons: z.array(z.string().min(1)).min(1).max(8),
  /** Every signal the status rules weighed, in a fixed order, and which way it points. */
  statusEvidence: z
    .array(
      z.object({
        signal: z.enum(EVIDENCE_SIGNALS),
        value: z.string().min(1).max(120),
        direction: z.enum(EVIDENCE_DIRECTIONS),
      }),
    )
    .max(EVIDENCE_SIGNALS.length),
  evidenceStrength: z.enum(EVIDENCE_STRENGTHS),
  evidenceNote: z.string().min(1).max(300),
  samples: z.object({
    commits: count.max(100),
    commitLimitReached: z.boolean(),
    botCommits: count.max(100),
    issues: count.max(30),
    forks: count.max(5),
    /** Closed pull requests checked for merges, at most 30. */
    closedPullRequests: count.max(30),
  }),
  readme: z.object({ text: z.string().max(6000), truncated: z.boolean() }).nullable(),
  revival: z.object({
    score: points(100),
    label: z.enum(REVIVAL_LABELS),
    breakdown: z.object({
      activity: points(25),
      issues: points(20),
      forks: points(10),
      license: points(10),
      noBacklog: points(15),
      notArchived: points(10),
      ci: points(10),
    }),
  }),
});
export type VitalSigns = z.infer<typeof vitalSignsSchema>;
export type RevivalLabel = (typeof REVIVAL_LABELS)[number];

// ---- Code study (.kiro/specs/code-study). ----

/** The default branch's file list from `GET /repos/{o}/{r}/git/trees/{branch}?recursive=1`. Only the fields we use. */
export const gitHubTreeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(
    z.object({
      path: z.string().max(1024),
      type: z.string().max(20),
      size: z.number().int().nonnegative().optional(),
    }),
  ),
});
export type GitHubTree = z.infer<typeof gitHubTreeSchema>;

/**
 * A repository's package.json. Only the top level is checked here: it must be a JSON object. The fields inside
 * (main, bin, exports, dependencies) are narrowed by the code study, which ignores anything of the wrong type.
 */
export const packageJsonSchema = z.record(z.string(), z.unknown());

/** The root package.json fields the workspace discovery reads: a list, or an object with a packages list. */
export const rootWorkspacesSchema = z.object({
  workspaces: z.union([z.array(z.unknown()), z.object({ packages: z.array(z.unknown()) })]).optional(),
});
