import { parseRepoUrl, repoKey, type RepoRef } from "./repoUrl";

export const README_SCAN_LIMIT = 2000;
const MOVED_URL_WINDOW = 300;

export const README_SIGNALS = ["deprecated", "moved", "seeking-maintainer", "none"] as const;
export type ReadmeSignal = (typeof README_SIGNALS)[number];

/** Words separated by any whitespace, so a phrase still matches when the README wraps a line inside it. */
const phrase = (words: string) => words.trim().split(/\s+/).join("\\s+");

const DEPRECATED = new RegExp(
  `\\b(?:${["deprecated", "no longer maintained", "unmaintained", "end of life", "end-of-life", "archived", "not maintained"]
    .map(phrase)
    .join("|")})\\b`,
  "i",
);

const MOVED_PHRASES = new RegExp(
  `\\b(?:${["moved to", "has moved", "renamed to", "superseded by", "replaced by"].map(phrase).join("|")})\\b` +
    // "use X instead", where X is one to three words.
    `|\\buse\\s+\\S+(?:\\s+\\S+){0,2}\\s+instead\\b`,
  "gi",
);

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

/** What the README says about the project's state. Deprecated beats moved, which beats seeking a maintainer. */
export function detectReadmeSignal(text: string): ReadmeSignal {
  const prose = readmeProse(text);
  if (DEPRECATED.test(prose)) return "deprecated";
  if (new RegExp(MOVED_PHRASES.source, "i").test(prose)) return "moved";
  if (SEEKING.test(prose)) return "seeking-maintainer";
  return "none";
}

const GITHUB_REPO_URL = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/gi;

/**
 * The new home of a moved project: the first GitHub repository URL within 300 characters after a
 * "moved" phrase, other than the repository itself. Null when the README names none.
 */
export function readmeMovedTo(text: string, self: RepoRef): RepoRef | null {
  const prose = readmeProse(text);
  for (const match of prose.matchAll(MOVED_PHRASES)) {
    const after = prose.slice(match.index + match[0].length, match.index + match[0].length + MOVED_URL_WINDOW);
    for (const url of after.matchAll(GITHUB_REPO_URL)) {
      const owner = url[1] ?? "";
      const repo = (url[2] ?? "").replace(/\.+$/, "");
      const parsed = parseRepoUrl(`https://github.com/${owner}/${repo}`);
      if (parsed.ok && repoKey(parsed.value) !== repoKey(self)) return parsed.value;
    }
  }
  return null;
}
