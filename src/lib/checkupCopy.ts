import type { CheckupErrorCode } from "./checkup";
import type { TriageClass } from "./triage";

// Words on the /checkup page. Coroner voice in headings and ghost lines only. Facts, counts and labels stay plain.
// Every error says what happened and what to do next. A ghost line is at most 15 words.

export const CHECKUP_TITLE = "Dependency check-up";
export const CHECKUP_TAGLINE = "Is your node_modules a graveyard?";
export const CHECKUP_LOADING = "Summoning the spirits...";

export const GHOST_INTAKE = "Paste your list. I will see who among them is breathing.";
export const GHOST_RESULTS = "The colour is a hint. The words are the verdict.";

/** Shown before every scan, as plain text. */
export const SEND_NOTICE = "Package names are sent to deps.dev, OSV and npm to look them up. Private and local packages are never sent. Nothing is stored.";

export const CLASS_GLYPH: Record<TriageClass, string> = {
  Healthy: "\u2713",
  "Finished-Stable": "\u25a0",
  Watch: "!",
  Critical: "\u2715",
  Unknown: "?",
};

/** One plain line per class, for the summary. Unknown never reads as fine. */
export const CLASS_MEANING: Record<TriageClass, string> = {
  Healthy: "Alive, with no concern found in the sources that answered.",
  "Finished-Stable": "Complete and not changing. No advisory found and not deprecated.",
  Watch: "A concern or a sign of decay. Keep an eye on it.",
  Critical: "Deprecated, archived, dead or with advisories. Act on it.",
  Unknown: "Séance could not tell. This does not mean safe.",
};

export const NO_RECOMMENDATION = "none: not enough data";

export const CHECKUP_ERRORS: Record<CheckupErrorCode | "RATE_LIMITED" | "INVALID_REQUEST" | "OFFLINE" | "FILE_TOO_BIG" | "FILE_TYPE" | "FILE_UNREADABLE" | "EMPTY" | "BAD_LINK" | "NO_SOURCE", string> = {
  TOO_LARGE: "That input is bigger than 200 KB. Paste only the dependency parts, or give a GitHub repository URL instead.",
  UNREADABLE: "The manifest would not parse. Check that it is complete and valid, then try again.",
  UNKNOWN_FORMAT: "Séance could not tell what kind of file that is. Use package.json, package-lock.json, requirements.txt or pyproject.toml.",
  NO_PACKAGES: "No dependencies were found in that file. Check that it lists some, then try again.",
  INVALID_URL: "That does not look like a GitHub repository link. Use https://github.com/owner/repo.",
  NO_MANIFEST: "No package.json, package-lock.json, requirements.txt or pyproject.toml was found at the root of that repository. It may be private. Paste the file instead.",
  GITHUB_UNAVAILABLE: "GitHub did not answer. Wait a minute and try again, or paste the file instead.",
  INTERNAL_ERROR: "Something went wrong in the morgue. Try again, and report it if it keeps happening.",
  RATE_LIMITED: "The spirits are overwhelmed. Wait a minute and ring again.",
  INVALID_REQUEST: "That request arrived in pieces. Check the input and try again.",
  OFFLINE: "The line to the morgue went dead. Check your connection and try again.",
  FILE_TOO_BIG: "That file is bigger than 200 KB. Paste only the dependency parts, or give a GitHub repository URL instead.",
  FILE_TYPE: "Only .json, .txt and .toml files can be read here. Choose package.json, package-lock.json, requirements.txt or pyproject.toml.",
  FILE_UNREADABLE: "That file could not be read. Choose it again, or paste its text instead.",
  EMPTY: "There is nothing to scan yet. Paste a manifest, choose a file or give a GitHub URL.",
  BAD_LINK: "That share link is damaged or too large to read. Ask for a fresh link, or paste the manifest.",
  NO_SOURCE: "There is nothing to scan yet. Paste a manifest, choose a file or give a GitHub URL.",
};

export const INTERRUPTED = "Scan interrupted, run it again. The rows below are partial, and the missing ones are not safe, only unchecked.";
