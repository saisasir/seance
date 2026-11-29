import type { ErrorCode } from "./errors";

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
  INTERNAL_ERROR: {
    headline: "Something went wrong in the morgue.",
    happened: "An unexpected error happened on our side.",
    nextStep: "Try again. If it keeps happening, report it.",
    retry: "refetch",
  },
};
