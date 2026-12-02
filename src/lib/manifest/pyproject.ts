import { parseRequirement } from "./requirements";
import { isExactPypiVersion, pypiPackage } from "./spec";
import type { ManifestPackage, RawParse } from "./types";

// A small TOML reader for the few shapes a pyproject.toml uses for dependencies. It is not a general TOML parser.
// Every loop moves forward by at least one character, and the input is capped by the caller, so the time is linear.

const MAX_LINES = 5000;
const MAX_STATEMENT_LINES = 400;
const MAX_DEPTH = 8;

type TomlValue =
  | { kind: "str"; value: string }
  | { kind: "arr"; items: TomlValue[] }
  | { kind: "tbl"; map: Map<string, TomlValue> }
  | { kind: "other" };

/** Removes a "# comment" that is outside a string. */
function stripTomlComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quote !== null) {
      if (c === "\\" && quote === '"') i += 1;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "#") return line.slice(0, i);
  }
  return line;
}

/** How many more "[" and "{" are open than closed, outside strings. */
function openDepth(text: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (quote !== null) {
      if (c === "\\" && quote === '"') i += 1;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "[" || c === "{") depth += 1;
    else if (c === "]" || c === "}") depth -= 1;
  }
  return depth;
}

/** The index of the first top-level "=", or -1. A "=" inside a quoted key does not count. */
function equalsAt(line: string): number {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quote !== null) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "=") return i;
  }
  return -1;
}

function unquoteKey(key: string): string {
  const k = key.trim();
  if (k.length >= 2 && ((k[0] === '"' && k.endsWith('"')) || (k[0] === "'" && k.endsWith("'")))) return k.slice(1, -1);
  return k;
}

function parseValue(src: string, start: number, depth: number): { value: TomlValue; end: number } {
  let i = start;
  while (i < src.length && (src[i] === " " || src[i] === "\t" || src[i] === "\n" || src[i] === "\r")) i++;
  if (i >= src.length) return { value: { kind: "other" }, end: i };
  const c = src[i] as string;
  if (c === '"' || c === "'") {
    // Triple-quoted strings are not used for dependencies: they are read as plain strings and the extra quotes stay in.
    let j = i + 1;
    let out = "";
    while (j < src.length && src[j] !== c) {
      if (c === '"' && src[j] === "\\" && j + 1 < src.length) {
        out += src[j + 1];
        j += 2;
      } else {
        out += src[j];
        j += 1;
      }
    }
    return { value: { kind: "str", value: out }, end: Math.min(j + 1, src.length) };
  }
  if (c === "[" || c === "{") {
    const isArray = c === "[";
    const close = isArray ? "]" : "}";
    const items: TomlValue[] = [];
    const map = new Map<string, TomlValue>();
    let j = i + 1;
    while (j < src.length) {
      while (j < src.length && (src[j] === " " || src[j] === "\t" || src[j] === "\n" || src[j] === "\r" || src[j] === ",")) j++;
      if (j >= src.length || src[j] === close) {
        j += 1;
        break;
      }
      if (depth >= MAX_DEPTH) {
        // Too deep: skip to the end rather than recurse.
        return { value: { kind: "other" }, end: src.length };
      }
      if (isArray) {
        const r = parseValue(src, j, depth + 1);
        items.push(r.value);
        j = Math.max(r.end, j + 1);
      } else {
        let k = j;
        while (k < src.length && src[k] !== "=" && src[k] !== "," && src[k] !== "}") k++;
        const key = unquoteKey(src.slice(j, k));
        if (src[k] !== "=") {
          j = Math.max(k, j + 1);
          continue;
        }
        const r = parseValue(src, k + 1, depth + 1);
        map.set(key, r.value);
        j = Math.max(r.end, k + 1);
      }
    }
    return { value: isArray ? { kind: "arr", items } : { kind: "tbl", map }, end: Math.min(j, src.length) };
  }
  let j = i;
  while (j < src.length && src[j] !== "," && src[j] !== "]" && src[j] !== "}" && src[j] !== "\n") j++;
  return { value: { kind: "other" }, end: Math.max(j, i + 1) };
}

type Statement = { section: string; key: string; value: TomlValue };

function readStatements(text: string): Statement[] {
  const lines = text.split(/\r?\n/, MAX_LINES);
  const out: Statement[] = [];
  let section = "";
  for (let i = 0; i < lines.length; i++) {
    const line = stripTomlComment(lines[i] as string).trim();
    if (line === "") continue;
    if (line.startsWith("[")) {
      if (line.startsWith("[[")) {
        section = `[[${line.replace(/^\[\[|\]\]\s*$/g, "").trim()}`;
      } else {
        const close = line.indexOf("]");
        section = close > 0 ? line.slice(1, close).split(".").map(unquoteKey).join(".") : "";
      }
      continue;
    }
    const eq = equalsAt(line);
    if (eq <= 0) continue;
    const key = unquoteKey(line.slice(0, eq));
    let rest = line.slice(eq + 1);
    let used = 0;
    while (openDepth(rest) > 0 && i + 1 < lines.length && used < MAX_STATEMENT_LINES) {
      i += 1;
      used += 1;
      rest += `\n${stripTomlComment(lines[i] as string)}`;
    }
    out.push({ section, key, value: parseValue(rest, 0, 0).value });
  }
  return out;
}

const PRIVATE_KEYS = ["git", "path", "url", "file", "develop"];

function poetryPackage(name: string, value: TomlValue, kind: "runtime" | "dev"): ManifestPackage | null {
  if (name === "python") return null;
  if (value.kind === "str") {
    const priv = /^(?:git\+|https?:|file:|\.|\/)/i.test(value.value.trim());
    return pypiPackage(name, value.value, kind, { priv, installed: isExactPypiVersion(value.value.trim()) ? value.value.trim() : null });
  }
  if (value.kind === "tbl") {
    const priv = PRIVATE_KEYS.some((k) => value.map.has(k) && k !== "develop");
    const version = value.map.get("version");
    const spec = version?.kind === "str" ? version.value : "";
    return pypiPackage(name, priv ? "private or local source" : spec, kind, { priv, installed: !priv && isExactPypiVersion(spec.trim()) ? spec.trim() : null });
  }
  return null;
}

export function parsePyproject(text: string): RawParse {
  const packages: ManifestPackage[] = [];
  let ignored = 0;
  const addRequirements = (value: TomlValue, kind: "runtime" | "dev") => {
    if (value.kind !== "arr") return;
    for (const item of value.items) {
      const pkg = item.kind === "str" ? parseRequirement(item.value, kind) : null;
      if (pkg) packages.push(pkg);
      else ignored += 1;
    }
  };
  for (const s of readStatements(text)) {
    if (s.section === "project" && s.key === "dependencies") addRequirements(s.value, "runtime");
    else if (s.section === "dependency-groups") addRequirements(s.value, "dev");
    else if (s.section === "tool.poetry.dependencies" || s.section === "tool.poetry.dev-dependencies" || /^tool\.poetry\.group\.[^.]+\.dependencies$/.test(s.section)) {
      const kind = s.section === "tool.poetry.dependencies" ? "runtime" : "dev";
      const pkg = poetryPackage(s.key, s.value, kind);
      if (pkg) packages.push(pkg);
      else if (s.key !== "python") ignored += 1;
    }
  }
  return { format: "pyproject.toml", packages, ignored };
}
