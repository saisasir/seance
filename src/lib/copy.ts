import type { AiFailureReason, ErrorCode } from "./errors";
import type { ScoreBreakdown } from "./score";
import type { ActivitySource, EvidenceDirection, EvidenceSignal, EvidenceStrength, RepoStatus } from "./status";

// All user-facing text in the coroner voice lives here. See .kiro/steering/voice.md.

/** An API error code, or OFFLINE when the browser could not reach Séance at all. */
export type UiErrorCode = ErrorCode | "OFFLINE";

export const LOADING_MESSAGES = [
  "Summoning the spirit...",
  "Checking the pulse (there is not one)...",
  "Dusting off the commit history...",
  "Interviewing the issue tracker...",
  "Measuring the cobwebs...",
  "Drafting the death certificate...",
] as const;

/** Fixed text for screen readers, so they hear one announcement instead of every rotating message. */
export const LOADING_ANNOUNCEMENT = "Summoning the spirit. The autopsy is loading.";

// In the order they appear in the page. Was cause, vitals, signals, timeline, score. report-layout: the verdict (score,
// cause) comes first, then the three health cards (signals, timeline, vitals). Plan G: ecosystem and the recovery plan sit in the row\n// with the forks, and the wide community card follows (was forks, community, ecosystem, plan).
export const SECTION_IDS = [
  "header",
  "score",
  "cause",
  "signals",
  "timeline",
  "vitals",
  "purpose",
  "broke",
  "steps",
  "forks",
  "ecosystem",
  "plan",
  "community",
  "code",
  "alternatives",
  "evidence",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** One sentence per section, at most 15 words. */
export const GHOST_LINES: Record<SectionId, string> = {
  header: "Gather round, mourners, while I read the certificate aloud.",
  cause: "Here is what the evidence says finished it off.",
  vitals: "These numbers cannot lie, though they do enjoy sulking.",
  signals: "Every clue I weighed, and which way each one points.",
  timeline: "Watch the commits fade like candles in a draft.",
  score: "The stamp is final, unless someone brave objects.",
  purpose: "Before the dust, this project had a dream.",
  broke: "Nobody dies of one thing, except perhaps neglect.",
  steps: "Bring a flashlight and take these in order.",
  forks: "Some relatives are still breathing, and they have forks.",
  community: "Somebody may already have stitched this body back together.",
  code: "I read a few bones and say exactly which ones.",
  ecosystem: "The registries keep records, and I read them aloud.",
  plan: "A plan is only as honest as the evidence behind it.",
  alternatives: "If this grave feels too deep, visit the neighbors.",
  evidence: "I show my work, because ghosts have standards.",
};

/** Section lines that change with the status. Same rules: one sentence, at most 15 words. */
export const GHOST_LINES_BY_STATUS: Record<RepoStatus, Partial<Record<SectionId, string>>> = {
  dead: {},
  complete: {
    header: "Good news, mourners: this one is resting, not rotting.",
    cause: "Quiet is not dead; sometimes the work is simply done.",
    score: "Here the number measures health, not how hard a revival would be.",
    broke: "I checked twice and found nothing broken.",
    steps: "No resurrection needed, just a little care if you move in.",
  },
  alive: {
    header: "False alarm, mourners: this patient still has a pulse.",
    cause: "Here is what keeps this one out of my morgue.",
    broke: "Even the living have aches, so here they are.",
    steps: "No shovel needed, just some care and attention.",
    community: "The patient lives, so these patches belong upstream.",
  },
};

/** The recovery plan (.kiro/specs/recovery-architect). Facts stay plain; see voice.md. */
export const PLAN_COPY = {
  title: "Recovery plan",
  intro:
    "Séance drafts a plan from the evidence above. Each action cites the facts it rests on, and code checks every citation.",
  cost: "This asks the AI analyst and takes a few seconds.",
  button: "Draft recovery plan",
  loading: "Drafting the recovery plan...",
  retry: "Draft again",
  notRequested: "The recovery plan was not loaded. Reload the page to summon it.",
  checkedNote: "Evidence IDs were checked by code. The wording of the plan is the AI's opinion, so check it against the evidence.",
  downloadMd: "Download RECOVERY_PLAN.md",
  downloadJson: "Download plan as JSON",
  downloadStarted: "Download started. The plan is yours.",
  removed: (n: number) =>
    `Code discarded ${n} AI suggestion${n === 1 ? "" : "s"} that cited evidence which does not exist or mentioned an unknown pull request.`,
  lowered: (n: number) =>
    `Code lowered ${n} critical priorit${n === 1 ? "y" : "ies"} to high, because no blocking evidence was cited.`,
  capped: (n: number) => `Code cut ${n} item${n === 1 ? "" : "s"} that went over the limit for a section.`,
  /** Shown for a section with no valid item. Same words as NOT_ENOUGH_EVIDENCE in recoveryPlan.ts (a test checks it). */
  notEnough: "Not enough evidence was collected for this section.",
  /** The ten sections (.kiro/specs/recovery-plan-sections). Titles are plain. Each ghost line is at most 15 words. */
  sections: {
    summary: { title: "Executive summary", ghost: "The short version, before the long one." },
    rootCauses: { title: "Root causes", ghost: "Every death has a cause. I checked the paperwork." },
    currentState: { title: "Current state", ghost: "Some parts still twitch. Others are properly gone." },
    actions: { title: "Priority actions", ghost: "Do these first. The dead can wait, the deadlines cannot." },
    migration: { title: "Migration and dependency plan", ghost: "Moving house, with furniture from the last decade." },
    testing: { title: "Testing strategy", ghost: "Poke it gently, then check it still does not bite." },
    deployment: { title: "Deployment and release plan", ghost: "Releasing a revived thing back into the wild." },
    roadmap: { title: "Roadmap", ghost: "A week, a month, then the long haunting." },
    risks: { title: "Risks", ghost: "Here be dragons, and one very old cron job." },
    decision: { title: "Decision", ghost: "The coroner signs the form. Code has the final say." },
  },
  phases: { firstWeek: "First week", firstMonth: "First month", later: "Later" },
  states: { works: "Works", broken: "Broken" },
  decision: {
    recommendation: "Code recommendation",
    verdict: "AI verdict",
    conflict: "The AI's verdict contradicted the code's recommendation or the project's status, so code dropped it.",
    noVerdict: "The AI gave no verdict that the evidence supports.",
  },
  actionsHeading: "Actions",
  risksHeading: "Risks",
  unknownsHeading: "What could not be checked",
  stepsLabel: "Steps",
  evidenceLabel: "Evidence",
  priority: { critical: "Critical", high: "High", medium: "Medium", low: "Low" },
  area: {
    dependencies: "Dependencies",
    security: "Security",
    community: "Community",
    testing: "Testing",
    deployment: "Deployment",
    maintenance: "Maintenance",
    architecture: "Architecture",
  },
} as const;

/** Community fixes waiting (.kiro/specs/community-fixes). Facts stay plain; see voice.md. */
export const COMMUNITY_COPY = {
  title: "Community fixes waiting",
  loading: "Searching the crypt for unmerged fixes...",
  notRequested: "Community fixes were not loaded. Reload the page to summon them.",
  retry: "Search again",
  emptyHeading: "No fixes waiting in the sample.",
  maintainedHeading: "Community-maintained fork",
  maintainedNone: "No community-maintained fork with real code changes was found.",
  maintainedUnknown: "Unknown. GitHub did not answer for some forks, so a community-maintained fork may exist. Reload in a few minutes.",
  maintainedRule:
    "Listed only when a fork has at least 3 commits by people ahead of the original, changes source files, and was pushed in the last 180 days. Only the 5 most recently pushed forks are looked at.",
  /** How many forks the section compared. Only the 5 most recently pushed forks are looked at (maintainedRule). */
  maintainedCompared: (n: number) => `${n} fork${n === 1 ? " was" : "s were"} compared against the original.`,
  pullsUnknown: "GitHub did not answer the pull request list, so open pull requests are unknown. Reload in a few minutes.",
  notCheckedNext: "Check those on GitHub.",
  notCheckedReason: {
    unavailable: "GitHub did not answer",
    "branch-missing": "no branch with the default branch's name",
  },
  method:
    "Only changes to source, tests or dependencies count. Bots, drafts, and docs-only or CI-only changes are left out. Every link goes to GitHub.",
} as const;

/** The alternatives comparison (.kiro/specs/alternatives-comparison). Facts stay plain; see voice.md. */
export const ALTERNATIVES_COPY = {
  button: "Compare them in the morgue",
  buttonHint: "Reads GitHub for each verified alternative. No AI writes the comparison.",
  loading: "Measuring the alternatives against the deceased...",
  retry: "Compare again",
  notRequested: "The comparison was not loaded. Reload the page to summon it.",
  notReady:
    "The report is no longer in the server's memory, so there is nothing to compare yet. Reload the page to load the report again, then compare.",
  noRows: "No verified alternatives to compare. The comparison needs at least one alternative that GitHub confirmed.",
  suitsHeading: "Why it may suit you",
  notSuitHeading: "Why it may not",
  suitsEmpty: "No rule matched. That does not make it a bad choice.",
  notSuitEmpty: "No rule matched. That does not make it a good choice.",
  incomplete: "GitHub did not answer for part of this comparison. Unknown values are shown as unknown. Compare again in a few minutes.",
  omitted: (n: number) => `${n} more verified alternative${n === 1 ? " was" : "s were"} not compared. The limit is 3.`,
  method:
    "Built from GitHub data only, by fixed rules. The AI did not write it. Two GitHub requests per alternative: the repository and its latest release. Commits per year are not collected.",
  activity: {
    "more-active": "More active than the original (later last push)",
    "less-active": "Less active than the original (earlier last push)",
    similar: "Similar activity to the original (last pushes within 30 days)",
    unknown: "unknown",
  },
  license: {
    same: "Same as the original",
    different: "Different from the original",
    unknown: "unknown",
  },
} as const;

/** The ecosystem record (.kiro/specs/ecosystem-record). Facts stay plain; see voice.md. */
export const ECOSYSTEM_COPY = {
  title: "Ecosystem record",
  loading: "Consulting the registries...",
  notRequested: "The ecosystem record was not loaded. Reload the page to summon it.",
  retry: "Consult again",
  noPackages: "deps.dev maps no published package to this repository. That does not prove none exists.",
  packagesUnknown: "deps.dev did not answer the package list, so the published packages are unknown. Reload in a few minutes.",
  scorecardNone: "deps.dev has no OpenSSF Scorecard for this repository.",
  scorecardUnknown: "deps.dev did not answer, so the Scorecard is unknown. Reload in a few minutes.",
  incomplete: "Some requests went unanswered, so parts of this record say unknown. Reload in a few minutes.",
  moreMapped: (listed: number, total: number) => `Showing ${listed} of ${total} packages that deps.dev maps to this repository.`,
  level: {
    concerns: "Concerns found",
    "none-found": "No concerns found",
    unknown: "Unknown",
  },
  method:
    "Sources: deps.dev (package versions, advisories, OpenSSF Scorecard) and npm (weekly downloads). Only the latest version of each package is read. This is a record of published packages, not a scan of this repository's own dependencies. deps.dev also maps packages that other people built from copies of the repository, so a package named like the repository comes first, and you should open a package page before you trust a name.",
} as const;/** The death timeline (.kiro/specs/death-timeline). Facts stay plain; see voice.md. */
export const TIMELINE_COPY = {
  title: "Project timeline",
  eventsHeading: "Dated events",
  noEvents: "GitHub returned no usable date for this repository, so no event can be listed.",
  verified: "Verified",
  trendsHeading: "Readings from the commit sample",
  inferred: "These are readings, not facts, and they are not a date of death.",
  method: "Dates come from GitHub. Release history, issue dates and the date of archiving are not read, so they are not shown.",
} as const;
/** The resurrection simulator (.kiro/specs/resurrection-simulator). Facts stay plain; see voice.md. */
export const SIMULATOR_COPY = {
  title: "Resurrection simulator",
  intro: "Tick the fixes you would make and see what the same score rules would give.",
  hypothetical: "Hypothetical. This is arithmetic on the score rules above, not a prediction that the fixes would work.",
  groupLabel: "Fixes to try",
  off: "The simulator cannot rebuild this score from the vital signs, so it is off. Read the score breakdown above instead.",
  real: "Real score",
  simulated: "If you made these fixes",
  noChange: "Nothing ticked changes the score.",
  gain: (n: number) => `That is ${n} point${n === 1 ? "" : "s"} more.`,
  unavailable: "Not available",
  reset: "Clear the ticks",
} as const;
/** The summary of the folded score parts, under the gauge. */
export const SCORE_PARTS_TOGGLE = "See the 7 parts";
/** The control that opens the rest of a long list. It always says how many there are. */
export const showAll = (n: number): string => `Show all (${n})`;
/** The control on a long card. It opens the card across the whole row, and the same control closes it again. */
export const SHOW_MORE = "Show more";
export const SHOW_LESS = "Show less";
export const SHOW_FIRST_EVIDENCE = 4;
export const SHOW_FIRST_VITALS = 4;
export function ghostLine(section: SectionId, status: RepoStatus = "dead"): string {
  return GHOST_LINES_BY_STATUS[status][section] ?? GHOST_LINES[section];
}

export type StatusCopy = {
  badge: string;
  certificate: string;
  timeLabel: string;
  causeTitle: string;
  brokeTitle: string;
  stepsTitle: string;
  scoreTitle: string;
};

export const STATUS_COPY: Record<RepoStatus, StatusCopy> = {
  dead: {
    badge: "Status: Dead",
    certificate: "Death Certificate",
    timeLabel: "Time of death",
    causeTitle: "Cause of death",
    brokeTitle: "What broke it",
    stepsTitle: "Resurrection steps",
    scoreTitle: "Revival Score",
  },
  complete: {
    badge: "Status: Complete",
    certificate: "Certificate of Completion",
    timeLabel: "Resting since",
    causeTitle: "Why it is quiet",
    brokeTitle: "What is broken",
    stepsTitle: "Next steps",
    scoreTitle: "Health score",
  },
  alive: {
    badge: "Status: Alive",
    certificate: "Proof of Life",
    timeLabel: "Last pulse",
    causeTitle: "Why it is still breathing",
    brokeTitle: "What hurts",
    stepsTitle: "Next steps",
    scoreTitle: "Revival Score",
  },
};

export const SCORE_PART_LABELS: Record<keyof ScoreBreakdown, string> = {
  activity: "Recent activity",
  issues: "Issue health",
  forks: "Active forks",
  license: "License",
  noBacklog: "No backlog",
  notArchived: "Not archived",
  ci: "CI on the default branch",
};

export const SCORE_EXPLAINER =
  "How this score works: seven checks on the GitHub data add up to 100, using fixed rules and no AI.";

/** Shown next to the score. See .kiro/specs/signal-depth, Requirement 6.1. */
export const SCORE_LIMITS_NOTE =
  "What this cannot see: private code, code quality, or security flaws. It samples at most 100 commits, 30 issues, and 100 pull requests.";

/** Where the Activity points came from. */
export const ACTIVITY_SOURCE_TEXT: Record<ActivitySource, string> = {
  commit: "from last human commit",
  release: "from last release",
  "merged-pr": "from last merged pull request",
  none: "no activity found",
};

export const EVIDENCE_LABELS: Record<EvidenceSignal, string> = {
  archived: "Archived on GitHub",
  lastCommit: "Last human commit",
  lastRelease: "Last release",
  lastMergedPullRequest: "Last merged pull request",
  ci: "CI on the default branch",
  contributors: "People committing",
  commitTrend: "Commit trend",
  unansweredIssues: "Unanswered issues",
  openPullRequests: "Open pull requests",
  readme: "README",
  silence: "Long silence",
  license: "License",
  issueCloseRate: "Closed issues",
};

export const DIRECTION_LABELS: Record<EvidenceDirection, string> = {
  alive: "Sign of life",
  decay: "Sign of decay",
  neutral: "Neutral",
};

export const evidenceBadge = (strength: EvidenceStrength) => `Evidence: ${strength}`;

/** The notice on a report whose AI step failed. The reason line comes from AI_REASON_COPY. */
export const AI_NOTES_UNAVAILABLE = "The coroner's notes are unavailable.";

/** Shown in place of the RESURRECT.md download when there are no coroner's notes. */
export const DOWNLOAD_UNAVAILABLE = "No checklist without the coroner's notes. Try again in a few minutes.";

/** Shown on the home page when the URL field is empty. */
export const EMPTY_URL_MESSAGE =
  "The case file is blank. Paste a GitHub repository URL, then press Summon.";

export type ErrorCopy = {
  headline: string;
  /** What happened. */
  happened: string;
  /** What the user should do next. */
  nextStep: string;
  /** "refetch" asks the API again. "home" goes back to the input page, because asking again cannot help. */
  retry: "refetch" | "home";
};

export const ERROR_COPY: Record<UiErrorCode, ErrorCopy> = {
  INVALID_URL: {
    headline: "That address leads nowhere.",
    happened: "We could not read that as a GitHub repository link.",
    nextStep: "Paste a link like https://github.com/owner/repo, then try again.",
    retry: "home",
  },
  REPO_NOT_FOUND: {
    headline: "No body found at that address.",
    happened: "GitHub has no public repository there. It may be private, renamed, or never born.",
    nextStep: "Check the spelling of the URL, then try again.",
    retry: "home",
  },
  GITHUB_RATE_LIMITED: {
    headline: "GitHub's records office is closed.",
    happened: "GitHub told us to slow down, so we could not fetch the files.",
    nextStep: "Wait a few minutes, then try again.",
    retry: "refetch",
  },
  RATE_LIMITED: {
    headline: "The spirits are overwhelmed.",
    happened: "You sent more than ten requests in a minute.",
    nextStep: "Wait a minute, then ring again.",
    retry: "refetch",
  },
  AI_FAILED: {
    headline: "The coroner's notes are unreadable.",
    happened: "The AI analyst gave us a report we could not trust, so we threw it out.",
    nextStep: "Try again in a minute.",
    retry: "refetch",
  },
  NETWORK_ERROR: {
    headline: "The line to GitHub's graveyard went dead.",
    happened: "We could not reach GitHub.",
    nextStep: "Try again in a moment.",
    retry: "refetch",
  },
  OFFLINE: {
    headline: "The line to the morgue went dead.",
    happened: "Your browser could not reach Séance.",
    nextStep: "Check your internet connection, then try again.",
    retry: "refetch",
  },
  UPSTREAM_ERROR: {
    headline: "GitHub sent a garbled message from beyond.",
    happened: "GitHub replied with something we could not understand.",
    nextStep: "Try again in a few minutes.",
    retry: "refetch",
  },
  INVALID_REQUEST: {
    headline: "That request arrived in pieces.",
    happened: "Séance could not read the request your browser sent.",
    nextStep: "Go back to the front desk and start again.",
    retry: "home",
  },
  DAILY_LIMIT: {
    headline: "The coroner has gone home for the night.",
    happened: "Séance has used up today's budget for AI autopsies.",
    nextStep: "Come back tomorrow, or try one of the famous graves on the front page.",
    retry: "home",
  },
  INTERNAL_ERROR: {
    headline: "Something went wrong in the morgue.",
    happened: "An unexpected error happened on our side.",
    nextStep: "Try again. If it keeps happening, report it.",
    retry: "refetch",
  },
};

/**
 * Why the coroner's notes are missing, per AI failure reason. Used in the notice on a report without notes, and on
 * the AI_FAILED error screen. "home" means asking again cannot help until the site owner acts.
 * See .kiro/specs/signal-depth, Requirement 5.2.
 */
export const AI_REASON_COPY: Record<AiFailureReason, ErrorCopy> = {
  KEY_MISSING: {
    headline: "The coroner has no key to the morgue.",
    happened: "This site has no working key for its AI service.",
    nextStep: "The site owner must add the AI key.",
    retry: "home",
  },
  QUOTA: {
    headline: "The coroner is swamped.",
    happened: "The AI service is busy or out of quota for now.",
    nextStep: "Wait a few minutes, then try again.",
    retry: "refetch",
  },
  BILLING: {
    headline: "The coroner's bill is unpaid.",
    happened: "The AI service refused because of a billing problem on this site.",
    nextStep: "The site owner must check the AI billing account.",
    retry: "home",
  },
  TIMEOUT: {
    headline: "The coroner fell asleep mid-sentence.",
    happened: "The AI service took too long to answer.",
    nextStep: "Try again.",
    retry: "refetch",
  },
  BAD_ANSWER: {
    headline: "The coroner's notes are unreadable.",
    happened: "The AI gave notes we could not trust, so we threw them out.",
    nextStep: "Try again, or pick another repository.",
    retry: "refetch",
  },
  REFUSED: {
    headline: "The coroner refused this case.",
    happened: "The AI service declined to write notes for this repository.",
    nextStep: "Try again, or pick another repository.",
    retry: "refetch",
  },
};

/** The repository's own dependency list inside the ecosystem record (.kiro/specs/own-dependencies). Facts stay plain. */
export const OWN_DEPS_COPY = {
  heading: "Your own dependencies",
  intro: "The packages this repository installs, read from its root files. Each one is compared with the default version the registry lists for it (normally its latest stable release).",
  loading: "Reading the repository's own dependency list...",
  retry: "Read again",
  show: "Show your dependencies",
  hide: "Hide your dependencies",
  noManifest: "No package.json, package-lock.json, requirements.txt or pyproject.toml was found at the root of this repository, so its own dependencies were not read.",
  unreadable: "The root manifest could not be read. Check that the file is valid, then reload the page.",
  unavailable: "GitHub did not answer for the root files, so the list is not available. Reload in a few minutes.",
  noRuntime: "No runtime dependencies are listed in the root manifest.",
  incomplete: "Some answers were missing, so some values read unknown. They are not safe, only unchecked. Reload in a few minutes.",
  counts: (c: { current: number; behind: number; range: number; unknown: number; private: number; withAdvisories: number }) =>
    `${c.current} current, ${c.behind} behind the default version, ${c.range} given as a range, ${c.unknown} unknown, ${c.private} private or local, ${c.withAdvisories} with known advisories.`,
  devCount: (n: number) => `${n} dev dependenc${n === 1 ? "y" : "ies"} listed, not checked.`,
  skipped: (n: number) => `${n} runtime dependenc${n === 1 ? "y" : "ies"} beyond the first 25 were not checked.`,
  statusLabel: {
    current: "Current",
    behind: "Behind the default",
    range: "Range: installed unknown",
    unknown: "Unknown",
    private: "Not looked up",
  },
  advisoryLabel: {
    none: "No advisories found (OSV)",
    found: (n: number) => `${n} known advisor${n === 1 ? "y" : "ies"} (OSV)`,
    unknown: "Advisories unknown",
    "not-checked": "Advisories not checked",
  },
  installed: "Installed",
  latest: "Registry default",
  requested: "Declared",
  noVersion: "unknown",
  linkNote: "(opens in a new tab)",
};
