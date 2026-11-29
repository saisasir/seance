import type { ReadmeSignal } from "./readmeSignal";
import type { OptionalSignal } from "./schemas";

export const STATUSES = ["alive", "complete", "dead"] as const;
export type RepoStatus = (typeof STATUSES)[number];

export const CI_STATUSES = ["passing", "failing", "unknown"] as const;
export type CiStatus = (typeof CI_STATUSES)[number];

export const COMMIT_TRENDS = ["growing", "steady", "declining", "unknown"] as const;
export type CommitTrend = (typeof COMMIT_TRENDS)[number];

/** Which signal gave the freshest activity. */
export const ACTIVITY_SOURCES = ["commit", "release", "merged-pr", "none"] as const;
export type ActivitySource = (typeof ACTIVITY_SOURCES)[number];

export const EVIDENCE_SIGNALS = [
  "archived",
  "lastCommit",
  "lastRelease",
  "lastMergedPullRequest",
  "ci",
  "contributors",
  "commitTrend",
  "unansweredIssues",
  "openPullRequests",
  "readme",
  "silence",
  "license",
  "issueCloseRate",
] as const;
export type EvidenceSignal = (typeof EVIDENCE_SIGNALS)[number];

export const EVIDENCE_DIRECTIONS = ["alive", "decay", "neutral"] as const;
export type EvidenceDirection = (typeof EVIDENCE_DIRECTIONS)[number];

export const EVIDENCE_STRENGTHS = ["high", "medium", "low"] as const;
export type EvidenceStrength = (typeof EVIDENCE_STRENGTHS)[number];

/** One signal code weighed. `value` is built from numbers and fixed words, never from README text. */
export type StatusEvidence = { signal: EvidenceSignal; value: string; direction: EvidenceDirection };

export type StatusSignals = {
  /** Days since the last commit by a human. Null when the sample has no human commit. */
  daysSinceLastRealCommit: number | null;
  /** Days since the latest full release was published. Null when there is none or it is unavailable. */
  daysSinceLastRelease: number | null;
  /** Days since the latest merge by a human, among recently closed pull requests. */
  daysSinceLastMergedPullRequest: number | null;
  openIssueCount: number;
  percentUnansweredIssues: number | null;
  issuesSampled: number;
  openPullRequestCount: number;
  daysSinceOldestOpenPullRequest: number | null;
  archived: boolean;
  readmeSignal: ReadmeSignal;
  /** "owner/repo" named by a "moved" README, or null. */
  movedTo: string | null;
  ciStatus: CiStatus;
  /** Days since the latest CI run that passed or failed. Null when there is none. */
  daysSinceLatestCiRun: number | null;
  commitTrend: CommitTrend;
  distinctContributors12m: number;
  issueCloseRate: number | null;
  hasLicense: boolean;
  /** The 100-commit, 30-issue, or 100-pull-request sample limit was hit. */
  sampleLimitHit: boolean;
  unavailableSignals: readonly OptionalSignal[];
  /** Shown for context only. Stars and forks never change the status. */
  stars: number;
  forks: number;
};

export type StatusResult = {
  status: RepoStatus;
  reasons: string[];
  evidence: StatusEvidence[];
  evidenceStrength: EvidenceStrength;
  evidenceNote: string;
  activitySource: ActivitySource;
  daysSinceLastActivity: number | null;
};

const ALIVE_DAYS = 365;
const SILENCE_DAYS = 730;
const MIN_ISSUES_FOR_SHARE = 5;
const UNANSWERED_DECAY_PERCENT = 50;
const STALE_PR_COUNT = 3;
const STALE_PR_DAYS = 365;
const RECENT_CI_DAYS = 365;

const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const ago = (days: number) => (days === 0 ? "today" : `${plural(days, "day")} ago`);

const UNAVAILABLE_NAMES: Record<OptionalSignal, string> = { release: "releases", mergedPulls: "merged pull requests", ci: "CI" };

/** The freshest of the three activity dates. Ties go to commits, then releases. */
export function freshestActivity(
  s: Pick<StatusSignals, "daysSinceLastRealCommit" | "daysSinceLastRelease" | "daysSinceLastMergedPullRequest">,
): { days: number | null; source: ActivitySource } {
  const candidates: [number | null, ActivitySource][] = [
    [s.daysSinceLastRealCommit, "commit"],
    [s.daysSinceLastRelease, "release"],
    [s.daysSinceLastMergedPullRequest, "merged-pr"],
  ];
  let best: { days: number; source: ActivitySource } | null = null;
  for (const [days, source] of candidates) {
    if (days !== null && (best === null || days < best.days)) best = { days, source };
  }
  return best ?? { days: null, source: "none" };
}

function lastCommitText(days: number | null): string {
  if (days === null) return "No human commit was found in the sampled commits";
  if (days === 0) return "The last human commit was today";
  return `The last human commit was ${plural(days, "day")} ago`;
}

function activityText(days: number | null, source: ActivitySource): string {
  if (source === "release" && days !== null) return `The last release was published ${ago(days)}`;
  if (source === "merged-pr" && days !== null) return `The last pull request was merged ${ago(days)}`;
  if (source === "commit") return lastCommitText(days);
  return "No human commit, release, or merged pull request was found in the samples";
}

const unansweredDecay = (s: StatusSignals) =>
  s.percentUnansweredIssues !== null && s.issuesSampled >= MIN_ISSUES_FOR_SHARE && s.percentUnansweredIssues >= UNANSWERED_DECAY_PERCENT;
const pullRequestDecay = (s: StatusSignals) =>
  s.openPullRequestCount >= STALE_PR_COUNT && s.daysSinceOldestOpenPullRequest !== null && s.daysSinceOldestOpenPullRequest >= STALE_PR_DAYS;

/** No activity of any kind for 730+ days (or none at all), a declining or unknown trend, and at most one contributor. */
function silence(s: StatusSignals, activityDays: number | null): boolean {
  return (
    (activityDays === null || activityDays >= SILENCE_DAYS) &&
    (s.commitTrend === "declining" || s.commitTrend === "unknown") &&
    s.distinctContributors12m <= 1
  );
}

type Decay = { kind: "readme" | "backlog" | "ci" | "silence"; reason: string };

/** The decay signals that hold. Each kind counts once. Whether they count for the status depends on quietness. */
function decaySignals(s: StatusSignals, activityDays: number | null): Decay[] {
  const out: Decay[] = [];
  // Reasons are fixed sentences. The new location and every other README word stay out of them.
  if (s.readmeSignal === "deprecated") out.push({ kind: "readme", reason: "The README says the project is deprecated or no longer maintained." });
  if (s.readmeSignal === "moved") {
    out.push({
      kind: "readme",
      reason: s.movedTo
        ? "The README says the project moved to another GitHub repository."
        : "The README says the project moved, but it names no GitHub repository as the new home.",
    });
  }
  if (s.readmeSignal === "seeking-maintainer") out.push({ kind: "readme", reason: "The README asks for a new maintainer." });

  const backlog: string[] = [];
  if (unansweredDecay(s)) backlog.push(`${Math.round(s.percentUnansweredIssues ?? 0)}% of the ${s.issuesSampled} most recent issues have no reply`);
  if (pullRequestDecay(s)) {
    backlog.push(`${plural(s.openPullRequestCount, "pull request")} are waiting, the oldest for ${plural(s.daysSinceOldestOpenPullRequest ?? 0, "day")}`);
  }
  if (backlog.length > 0) out.push({ kind: "backlog", reason: `${backlog.join(", and ")}.` });

  if (s.ciStatus === "failing") out.push({ kind: "ci", reason: "The last two finished CI runs on the default branch both failed." });

  if (silence(s, activityDays)) {
    const people =
      s.distinctContributors12m === 0 ? "nobody committed in the last year" : "only 1 person committed in the last year";
    out.push({
      kind: "silence",
      reason:
        activityDays === null
          ? `No human commit, release, or merged pull request was found in the samples, and ${people}.`
          : `No activity of any kind for ${plural(activityDays, "day")}, the commit trend is ${s.commitTrend}, and ${people}.`,
    });
  }
  return out;
}

function evidenceFor(s: StatusSignals, activityDays: number | null): StatusEvidence[] {
  const unavailable = (signal: OptionalSignal) => s.unavailableSignals.includes(signal);
  const freshness = (days: number | null): EvidenceDirection => (days !== null && days <= ALIVE_DAYS ? "alive" : "neutral");
  const ciRecent = s.daysSinceLatestCiRun !== null && s.daysSinceLatestCiRun <= RECENT_CI_DAYS;

  const ciValue = unavailable("ci")
    ? "unavailable"
    : s.ciStatus === "passing" && s.daysSinceLatestCiRun !== null
      ? `passing, last run ${ago(s.daysSinceLatestCiRun)}`
      : s.ciStatus;
  const readmeValue: Record<ReadmeSignal, string> = {
    deprecated: "says the project is deprecated",
    moved: "mentions a move",
    "seeking-maintainer": "asks for a new maintainer",
    none: "no warning phrase",
  };

  const items: StatusEvidence[] = [
    { signal: "archived", value: s.archived ? "yes" : "no", direction: s.archived ? "decay" : "neutral" },
    {
      signal: "lastCommit",
      value: s.daysSinceLastRealCommit === null ? "none in the sample" : ago(s.daysSinceLastRealCommit),
      direction: freshness(s.daysSinceLastRealCommit),
    },
    {
      signal: "lastRelease",
      value: unavailable("release") ? "unavailable" : s.daysSinceLastRelease === null ? "none published" : ago(s.daysSinceLastRelease),
      direction: freshness(s.daysSinceLastRelease),
    },
    {
      signal: "lastMergedPullRequest",
      value: unavailable("mergedPulls")
        ? "unavailable"
        : s.daysSinceLastMergedPullRequest === null
          ? "none among recently closed"
          : ago(s.daysSinceLastMergedPullRequest),
      direction: freshness(s.daysSinceLastMergedPullRequest),
    },
    {
      signal: "ci",
      value: ciValue,
      // An old passing run says little about today, so it is neutral. See signal-depth "stale CI".
      direction: s.ciStatus === "failing" ? "decay" : s.ciStatus === "passing" && ciRecent ? "alive" : "neutral",
    },
    {
      signal: "contributors",
      value: `${s.distinctContributors12m} in the last year`,
      direction: s.distinctContributors12m >= 2 ? "alive" : "neutral",
    },
    {
      signal: "commitTrend",
      value: s.commitTrend,
      direction: s.commitTrend === "growing" || s.commitTrend === "steady" ? "alive" : "neutral",
    },
    {
      signal: "unansweredIssues",
      value:
        s.percentUnansweredIssues === null ? "unknown" : `${Math.round(s.percentUnansweredIssues)}% of ${plural(s.issuesSampled, "recent issue")}`,
      direction: unansweredDecay(s) ? "decay" : "neutral",
    },
    {
      signal: "openPullRequests",
      value:
        s.openPullRequestCount === 0
          ? "none"
          : `${s.openPullRequestCount} open${s.daysSinceOldestOpenPullRequest === null ? "" : `, the oldest ${plural(s.daysSinceOldestOpenPullRequest, "day")} old`}`,
      direction: pullRequestDecay(s) ? "decay" : "neutral",
    },
    { signal: "readme", value: readmeValue[s.readmeSignal], direction: s.readmeSignal === "none" ? "neutral" : "decay" },
  ];
  if (silence(s, activityDays)) {
    items.push({
      signal: "silence",
      value: activityDays === null ? "no activity found" : `no activity for ${plural(activityDays, "day")}`,
      direction: "decay",
    });
  }
  items.push(
    { signal: "license", value: s.hasLicense ? "present" : "none", direction: "neutral" },
    { signal: "issueCloseRate", value: s.issueCloseRate === null ? "unknown" : `${Math.round(s.issueCloseRate)}% closed`, direction: "neutral" },
  );
  return items;
}

/**
 * How sure the status is, from how many signals agree with it. See .kiro/specs/signal-depth, Requirement 2.6.
 * A sample limit or an unavailable signal only lowers the rating when some signal also disagrees.
 */
export function rateEvidence(
  status: RepoStatus,
  evidence: readonly StatusEvidence[],
  s: Pick<StatusSignals, "openIssueCount" | "openPullRequestCount" | "ciStatus" | "hasLicense" | "sampleLimitHit" | "unavailableSignals"> & {
    backlogDecay: boolean;
  },
): { evidenceStrength: EvidenceStrength; evidenceNote: string; agree: number; disagree: number } {
  const count = (d: EvidenceDirection) => evidence.filter((e) => e.direction === d).length;
  let agree: number;
  let disagree: number;
  if (status === "alive") {
    agree = count("alive");
    disagree = count("decay");
  } else if (status === "dead") {
    agree = count("decay");
    disagree = count("alive");
  } else {
    // Complete: quiet for over a year (always true here), no backlog, no backlog decay, CI not failing, a license.
    agree = [true, s.openIssueCount === 0 && s.openPullRequestCount === 0, !s.backlogDecay, s.ciStatus !== "failing", s.hasLicense].filter(Boolean).length;
    disagree = count("decay");
  }

  const weakenedBy: string[] = [];
  if (s.sampleLimitHit) weakenedBy.push("the samples hit their size limits");
  if (s.unavailableSignals.length > 0) {
    weakenedBy.push(`GitHub did not answer for ${s.unavailableSignals.map((u) => UNAVAILABLE_NAMES[u]).join(" and ")}`);
  }
  const weakened = weakenedBy.length > 0 && disagree > 0;

  // Low: fewer than 2 signals agree, or as many point against the status as for it. High: 3 or more agree and no
  // sample limit or missing signal weakens a disagreement. Otherwise medium. A weakened disagreement caps the rating
  // at medium rather than forcing low: on the live benchmark the 30-issue and 100-PR samples are almost always full,
  // so "low" would have hit nearly every repository, however clear its evidence. See signal-depth, resolved conflict 4.
  const evidenceStrength: EvidenceStrength =
    agree < 2 || disagree >= agree ? "low" : agree >= 3 && !weakened ? "high" : "medium";
  const support = `${plural(agree, "signal")} ${agree === 1 ? "supports" : "support"} this status`;
  const against = disagree > 0 ? `, ${disagree} ${disagree === 1 ? "points" : "point"} the other way` : "";
  const evidenceNote = weakened
    ? `${support}${against}, and ${weakenedBy.join(" and ")}, so the picture may be incomplete.`
    : `${support}${against}.`;
  return { evidenceStrength, evidenceNote, agree, disagree };
}

/**
 * Alive, complete, or dead, from evidence first. Pure and deterministic.
 * See .kiro/specs/signal-depth, Requirement 2.1.
 *
 * a) Archived: dead, always.
 * b) Activity (human commit, release, or human-merged pull request) within 365 days: alive.
 * c) Quiet: dead only with two or more decay signals, and never with no backlog.
 * d) Otherwise complete, naming the one warning sign if there is one.
 * README phrases are one weak signal and never decide a status alone.
 */
export function classifyStatus(s: StatusSignals): StatusResult {
  const activity = freshestActivity(s);
  const fresh = activity.days !== null && activity.days <= ALIVE_DAYS;
  const decay = decaySignals(s, activity.days);
  const noBacklog = s.openIssueCount === 0 && s.openPullRequestCount === 0;
  const evidence = evidenceFor(s, activity.days);

  let status: RepoStatus;
  let reasons: string[];

  if (s.archived) {
    status = "dead";
    // With recent activity, archived is the only reason: the decay signals count only for quiet repositories.
    reasons = ["GitHub marks the repository as archived, so it is read-only.", ...(fresh ? [] : decay.map((d) => d.reason))];
  } else if (fresh) {
    status = "alive";
    reasons = [`${activityText(activity.days, activity.source)}.`];
    if (activity.source !== "commit") reasons.push(`${lastCommitText(s.daysSinceLastRealCommit)}.`);
    const recent =
      activity.source === "commit" ? "a human commit" : activity.source === "release" ? "a release" : "a merged pull request";
    if (s.readmeSignal === "deprecated") {
      reasons.push(`The README says the project is deprecated, but there was ${recent} within the last year, so the project is still active.`);
    }
    if (s.readmeSignal === "moved") {
      reasons.push(`The README mentions a move, but there was ${recent} within the last year, so the project is still active.`);
    }
    if (s.readmeSignal === "seeking-maintainer") reasons.push("The README asks for a new maintainer.");
  } else if (decay.length >= 2 && !noBacklog) {
    status = "dead";
    reasons = [`${activityText(activity.days, activity.source)}.`, ...decay.map((d) => d.reason)];
  } else {
    status = "complete";
    const quiet = activityText(activity.days, activity.source);
    const first =
      decay.length === 0
        ? `${quiet}, but nothing in the data points to decay.`
        : decay.length === 1
          ? `${quiet}, and only one warning sign showed up, which is not enough to call it dead.`
          : `${quiet}, and ${decay.length} warning signs showed up, but nothing is waiting for an answer, so it is not dead.`;
    reasons = [
      first,
      ...decay.map((d) => d.reason),
      noBacklog
        ? "There are no open issues or pull requests waiting for an answer."
        : `${plural(s.openIssueCount, "open issue")} and ${plural(s.openPullRequestCount, "open pull request")}, without the unanswered issues or stale pull requests that mark decay.`,
    ];
  }

  const rated = rateEvidence(status, evidence, { ...s, backlogDecay: decay.some((d) => d.kind === "backlog") });
  return {
    status,
    reasons,
    evidence,
    evidenceStrength: rated.evidenceStrength,
    evidenceNote: rated.evidenceNote,
    activitySource: activity.source,
    daysSinceLastActivity: activity.days,
  };
}
