import { isExactPypiVersion, isPypiName, pypiPackage } from "./spec";
import type { ManifestPackage, RawParse } from "./types";

const MAX_LINES = 5000;

/** Cuts a "# comment": a "#" at the start of the text or after whitespace. */
function stripComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "#" && (i === 0 || line[i - 1] === " " || line[i - 1] === "\t")) return line.slice(0, i);
  }
  return line;
}

/** Reads a name from the start of `s`: returns the name and the rest. */
function readName(s: string): { name: string; rest: string } {
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;
    if (c === "[" || c === "<" || c === ">" || c === "=" || c === "!" || c === "~" || c === ";" || c === "@" || c === " " || c === "\t" || c === "(") break;
    i += 1;
  }
  return { name: s.slice(0, i), rest: s.slice(i).trim() };
}

const URL_START = ["git+", "http:", "https:", "file:", "ssh:", "git:", "./", "../", "/", ".", "~", "\\"];

/**
 * One PEP 508 requirement ("name[extra]>=1 ; marker"). Returns null for a line that is not a named requirement.
 * A direct reference ("name @ url") is private or local: it is never looked up.
 */
export function parseRequirement(raw: string, kind: "runtime" | "dev"): ManifestPackage | null {
  let line = stripComment(raw).trim();
  if (line === "") return null;
  const lower = line.toLowerCase();
  if (URL_START.some((p) => lower.startsWith(p)) || line.startsWith("-")) return null;
  const hashAt = line.indexOf(" --");
  if (hashAt >= 0) line = line.slice(0, hashAt).trim();
  const { name, rest: afterName } = readName(line);
  if (!isPypiName(name)) return null;
  let rest = afterName;
  if (rest.startsWith("[")) {
    const close = rest.indexOf("]");
    if (close < 0) return null;
    rest = rest.slice(close + 1).trim();
  }
  const marker = rest.indexOf(";");
  if (marker >= 0) rest = rest.slice(0, marker).trim();
  // After the name only a version clause, a direct reference or nothing may follow. "hello world" is prose, not a package.
  if (rest !== "" && !"<>=!~(@".includes(rest[0] as string)) return null;
  if (rest.startsWith("@")) return pypiPackage(name, rest, kind, { priv: true });
  if (rest.startsWith("(") && rest.endsWith(")")) rest = rest.slice(1, -1).trim();
  let installed: string | null = null;
  if (rest.startsWith("===") || rest.startsWith("==")) {
    const v = rest.slice(rest.startsWith("===") ? 3 : 2).trim();
    if (!v.includes(",") && isExactPypiVersion(v)) installed = v;
  }
  return pypiPackage(name, rest, kind, { installed });
}

export function parseRequirements(text: string): RawParse {
  const packages: ManifestPackage[] = [];
  let ignored = 0;
  const lines = text.split(/\r?\n/, MAX_LINES);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i] as string;
    // A trailing backslash continues the requirement on the next line (used with --hash options).
    while (line.trimEnd().endsWith("\\") && i + 1 < lines.length) {
      line = `${line.trimEnd().slice(0, -1)} ${lines[i + 1] as string}`;
      i += 1;
    }
    const trimmed = stripComment(line).trim();
    if (trimmed === "") continue;
    const pkg = parseRequirement(line, "runtime");
    if (pkg) packages.push(pkg);
    else ignored += 1;
  }
  return { format: "requirements.txt", packages, ignored };
}
