import { linkableName, type CheckupRow, type DoneEvent } from "./checkup";
import { osvUrl, registryUrl, validVersion } from "./ecosystem";
import { repoFullName } from "./schemas";
import { stripLinks } from "./textSafety";
import { TRIAGE_CLASSES } from "./triage";

// TRIAGE.md: the check-up as a file to keep. Every name, reason and link is built here from validated values.
// Links go only to npmjs.com, pypi.org, github.com, osv.dev and deps.dev. See .kiro/specs/dependency-checkup, Requirement 5.

export const ALLOWED_LINK_HOSTS = ["www.npmjs.com", "pypi.org", "github.com", "osv.dev", "deps.dev"] as const;

const TEXT_CAP = 300;
const MD_SPECIAL = /[\\`*_{}[\]()#+!|~<>&]/g;
// Names of the sources we ourselves write in reasons. They look like host names to stripLinks, so they are kept.
const OUR_HOSTS = /(deps\.dev|osv\.dev)/gi;

/** Plain text that is safe in Markdown: no link, no HTML, no formatting. Used for every reason. */
export function mdText(input: string): string {
  const flat = input.replace(/[\r\n\t]+/g, " ").slice(0, TEXT_CAP);
  const cleaned = flat
    .split(OUR_HOSTS)
    .map((part, i) => (i % 2 === 1 ? part : stripLinks(part)))
    .join("");
  // "@" would let a Markdown renderer turn "name@host.tld" into a mailto link.
  // "//name" is the shape of a protocol-relative address. Nothing would render it as a link, but a zero-width space breaks the pair so no such shape survives.
  return cleaned.replace(/\/\/(?=[a-z0-9])/gi, "/\u200b/").replace(/@/g, " at ").replace(MD_SPECIAL, (c) => (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : `\\${c}`));
}

/** A package name as a code span, or a plain note when it is not a valid registry name. */
function mdName(name: string): string {
  return linkableName(name) ? `\`${name}\`` : "(name omitted: not a valid package name)";
}

const mdVersion = (v: string | null): string => (v !== null && validVersion(v) ? `\`${v}\`` : "unknown");

function depsDevUrl(row: CheckupRow): string | null {
  if (!linkableName(row.name)) return null;
  return `https://deps.dev/${row.ecosystem === "NPM" ? "npm" : "pypi"}/${encodeURIComponent(row.name)}`;
}

function links(row: CheckupRow): string[] {
  const out: string[] = [];
  if (row.privateOrLocal) return out;
  const registry = registryUrl(row.ecosystem, row.name);
  if (registry) out.push(`[${row.ecosystem === "NPM" ? "npm" : "PyPI"}](${registry})`);
  const deps = depsDevUrl(row);
  if (deps) out.push(`[deps.dev](${deps})`);
  if (row.sourceRepo !== null && repoFullName.safeParse(row.sourceRepo).success) out.push(`[source repository](https://github.com/${row.sourceRepo})`);
  for (const id of row.advisoryIds) {
    const url = osvUrl(id);
    if (url) out.push(`[${id.replace(MD_SPECIAL, "")}](${url})`);
  }
  return out;
}

export type TriageMdInput = {
  rows: readonly CheckupRow[];
  /** Packages dropped because of the 150 cap. */
  skipped: number;
  done: DoneEvent | null;
  now: Date;
};

export function buildTriageMd({ rows, skipped, done, now }: TriageMdInput): string {
  const lines: string[] = [];
  const counts = Object.fromEntries(TRIAGE_CLASSES.map((c) => [c, rows.filter((r) => r.class === c).length]));
  lines.push("# TRIAGE.md", "");
  lines.push(`Dependency check-up by Séance, ${now.toISOString().slice(0, 10)}. ${rows.length} packages checked.`, "");
  lines.push("Package names were sent to deps.dev, OSV and npm to look them up. Private and local packages were not sent. Nothing was stored.", "");
  lines.push("## Summary", "");
  for (const c of TRIAGE_CLASSES) lines.push(`- ${c}: ${counts[c]}`);
  lines.push("");
  const notes: string[] = [];
  if (skipped > 0) notes.push(`${skipped} packages beyond the first 150 were not checked.`);
  if (done?.budgetReached) notes.push("The GitHub call budget for one scan was reached, so some packages were not deep-checked.");
  if (done && done.timedOut > 0) notes.push(`${done.timedOut} packages were not checked because the scan ran out of time.`);
  if (done) notes.push(`${done.notDeepChecked} packages were classified from registry data only (not deep-checked).`);
  else notes.push("The scan did not finish. This list is partial.");
  for (const n of notes) lines.push(`- ${n}`);
  lines.push("", "Unknown means Séance could not tell. It does not mean safe.", "");

  lines.push("## Packages", "", "| Package | Installed | Class | Recommendation | Why |", "| --- | --- | --- | --- | --- |");
  for (const r of rows) {
    const why = mdText(r.reasons.slice(0, 3).join(" "));
    lines.push(`| ${mdName(r.name)} | ${mdVersion(r.installed)} | ${r.class} | ${r.recommendation ?? "none"} | ${why} |`);
  }
  lines.push("");

  lines.push("## Details", "");
  for (const r of rows) {
    lines.push(`### ${mdName(r.name)} (${r.ecosystem === "NPM" ? "npm" : "PyPI"})`, "");
    lines.push(`- Class: ${r.class}`);
    lines.push(`- Recommendation: ${r.recommendation ?? "none"}`);
    lines.push(`- Requested: ${mdText(r.requested)}`);
    lines.push(`- Installed: ${mdVersion(r.installed)}${r.installed === null ? " (a range or no version, so the latest version was checked)" : ""}`);
    lines.push(`- Deep check: ${r.deepLabel}`);
    for (let i = 0; i < r.reasons.length; i++) {
      const source = r.evidence[i]?.source;
      lines.push(`- ${mdText(r.reasons[i] ?? "")}${source ? ` (source: ${source})` : ""}`);
    }
    const l = links(r);
    if (l.length > 0) lines.push(`- Links: ${l.join(", ")}`);
    lines.push("");
  }
  return lines.join("\n");
}
