import { parseRepoUrl, repoKey, type RepoRef } from "./repoUrl";

export const README_SCAN_LIMIT = 2000;
const MOVED_URL_WINDOW = 300;

export const README_SIGNALS = ["deprecated", "moved", "seeking-maintainer", "none"] as const;
export type ReadmeSignal = (typeof README_SIGNALS)[number];

/** Words separated by any whitespace, so a phrase still matches when the README wraps a line inside it. */
const phrase = (words: string) => words.trim().split(/\s+/).join("\\s+");

/**
 * Phrases about the whole project. The bare words "deprecated" and "archived" are not enough: READMEs of
 * active projects use them for one part ("Installation via npm is deprecated", "the v1 branch is archived").
 * See .kiro/specs/deprecated-signal-precision.
 */
const DEPRECATED_PHRASES = [
  "no longer maintained",
  "not maintained",
  "unmaintained",
  "end of life",
  "end-of-life",
  ...["project", "repository", "package", "library", "repo"].map((thing) => `this ${thing} is deprecated`),
  "project is archived",
  "repository is archived",
  // Added by signal-depth, Group 4. Still whole-project phrases: the bare word "deprecated" never counts.
  "this project is now deprecated",
  "the project is deprecated",
  ...["crate", "module", "tool", "app"].map((thing) => `this ${thing} is deprecated`),
  "is fully deprecated",
];

const DEPRECATED = new RegExp(`\\b(?:${DEPRECATED_PHRASES.map(phrase).join("|")})\\b`, "i");

/** Phrases that almost always mean the project really moved. Always counted. */
const STRONG_MOVE = `\\b(?:${["moved to", "has moved", "renamed to"].map(phrase).join("|")})\\b`;

/**
 * Phrases that often appear in READMEs of projects that are still maintained ("superseded by a new version,
 * but this one is still well-maintained"). Counted only when the README does not say the project is maintained.
 */
const WEAK_MOVE =
  `\\b(?:${["superseded by", "replaced by"].map(phrase).join("|")})\\b` +
  // "use X instead", where X is one to three words.
  `|\\buse\\s+\\S+(?:\\s+\\S+){0,2}\\s+instead\\b`;

/** Phrases that say the project is still looked after. They only ever cancel weak move phrases. */
const MAINTAINED = `\\b(?:${["still maintained", "well-maintained", "well maintained", "actively maintained", "still supported"]
  .map(phrase)
  .join("|")})\\b`;

/** "not", "no longer", "never", or "n't" (straight or curly apostrophe). */
const NEGATION = /\b(?:not|never|no\s+longer)\b|n['\u2019]t\b/i;
const NEGATION_WINDOW = 25;

const SEEKING = new RegExp(
  `\\b(?:(?:looking\\s+for|seeking)\\s+(?:a\\s+)?(?:new\\s+)?maintainers?|help\\s+wanted:\\s*(?:a\\s+)?(?:new\\s+)?maintainers?|${phrase("adopt this")})\\b`,
  "i",
);

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Drops fenced code blocks. An unclosed fence runs to the end, as in Markdown. */
function stripFences(text: string): string {
  const out: string[] = [];
  let open: string | null = null;
  for (const line of text.split("\n")) {
    const fence = FENCE.exec(line)?.[1];
    if (open === null) {
      if (fence) open = fence;
      else out.push(line);
    } else if (fence && fence[0] === open[0] && fence.length >= open.length && line.trim() === fence) {
      open = null;
    }
  }
  return out.join("\n");
}

/**
 * The README text that signals are read from: the first 2,000 characters, without code.
 * Code is replaced by a space so the words around it don't run together.
 */
export function readmeProse(text: string): string {
  return stripFences(text.slice(0, README_SCAN_LIMIT).replace(/\r\n?/g, "\n"))
    .replace(/<pre[\s>][\s\S]*?(?:<\/pre>|$)/gi, " ")
    .replace(/<code[\s>][\s\S]*?(?:<\/code>|$)/gi, " ")
    .replace(/(`+)[\s\S]*?\1/g, " ");
}

/**
 * True when the 25 characters before `index`, within the same sentence, contain a negation.
 * "no longer actively maintained" is a warning, not a recommendation.
 * A sentence ends at ".", "!", "?", or a blank line. A single line break does not end it,
 * because READMEs wrap sentences across lines.
 */
function isNegated(prose: string, index: number): boolean {
  const before = prose.slice(Math.max(0, index - NEGATION_WINDOW), index);
  const sentence = before.split(/[.!?]|\n[ \t]*\n/).pop() ?? "";
  return NEGATION.test(sentence);
}

/** True when the README says the project is still looked after, in a way that is not negated. */
function saysMaintained(prose: string): boolean {
  return [...prose.matchAll(new RegExp(MAINTAINED, "gi"))].some((m) => !isNegated(prose, m.index));
}

type Move = { index: number; length: number };

/**
 * The move phrases that count, in text order: every strong phrase, and the weak phrases only when the
 * README does not say the project is maintained.
 */
function countingMoves(prose: string): Move[] {
  const find = (source: string): Move[] =>
    [...prose.matchAll(new RegExp(source, "gi"))].map((m) => ({ index: m.index, length: m[0].length }));
  const moves = find(STRONG_MOVE);
  if (!saysMaintained(prose)) moves.push(...find(WEAK_MOVE));
  return moves.sort((a, b) => a.index - b.index);
}

/** What the README says about the project's state. Deprecated beats moved, which beats seeking a maintainer. */
export function detectReadmeSignal(text: string): ReadmeSignal {
  const prose = readmeProse(text);
  if (DEPRECATED.test(prose)) return "deprecated";
  if (countingMoves(prose).length > 0) return "moved";
  if (SEEKING.test(prose)) return "seeking-maintainer";
  return "none";
}

const GITHUB_REPO_URL = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/gi;

/**
 * The new home of a moved project: the first GitHub repository URL within 300 characters after a move
 * phrase that counts, other than the repository itself. Null when the README names none.
 */
export function readmeMovedTo(text: string, self: RepoRef): RepoRef | null {
  const prose = readmeProse(text);
  for (const move of countingMoves(prose)) {
    const end = move.index + move.length;
    const after = prose.slice(end, end + MOVED_URL_WINDOW);
    for (const url of after.matchAll(GITHUB_REPO_URL)) {
      const owner = url[1] ?? "";
      const repo = (url[2] ?? "").replace(/\.+$/, "");
      const parsed = parseRepoUrl(`https://github.com/${owner}/${repo}`);
      if (parsed.ok && repoKey(parsed.value) !== repoKey(self)) return parsed.value;
    }
  }
  return null;
}
