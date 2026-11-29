import type { ErrorCode } from "./errors";
import type { ScoreBreakdown } from "./score";
import type { RepoStatus } from "./status";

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

export const SECTION_IDS = [
  "header",
  "cause",
  "vitals",
  "timeline",
  "score",
  "purpose",
  "broke",
  "steps",
  "forks",
  "alternatives",
  "evidence",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** One sentence per section, at most 15 words. */
export const GHOST_LINES: Record<SectionId, string> = {
  header: "Gather round, mourners, while I read the certificate aloud.",
  cause: "Here is what the evidence says finished it off.",
  vitals: "These numbers cannot lie, though they do enjoy sulking.",
  timeline: "Watch the commits fade like candles in a draft.",
  score: "The stamp is final, unless someone brave objects.",
  purpose: "Before the dust, this project had a dream.",
  broke: "Nobody dies of one thing, except perhaps neglect.",
  steps: "Bring a flashlight and take these in order.",
  forks: "Some relatives are still breathing, and they have forks.",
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
  },
};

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
  recency: "Recent human commits",
  issues: "Issue responsiveness",
  forks: "Active forks",
  license: "License",
  noBacklog: "No backlog",
  notArchived: "Not archived",
};

export const SCORE_EXPLAINER =
  "How this score works: six checks on the GitHub data add up to 100, using fixed rules and no AI.";

/** Shown on the home page when the URL field is empty. */
export const EMPTY_URL_MESSAGE =
  "The tombstone is blank. Paste a GitHub repository URL, then press Summon.";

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
    happened: "You asked for more than ten autopsies in a minute.",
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
