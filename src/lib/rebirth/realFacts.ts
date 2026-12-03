import type { OwnDependenciesReport } from "../ownDependencies";
import type { VitalSigns } from "../schemas";
import { licenseState } from "./prompt";

// What the workflow map says about the repository the reader chose (.kiro/specs/rebirth-prompt). Pure. Every line is a
// fact Séance measured, or says plainly that Séance did not read that part. With no repository loaded, each function
// gives back placeholders (null), and the map shows what each box means instead.

const UNKNOWN = "Unknown";
const day = (iso: string | null): string => (iso === null ? UNKNOWN : iso.slice(0, 10));
const count = (n: number): string => n.toLocaleString("en-US");

export type FactBox = { label: string; sub: string; value: string | null };

/** Stage 1: the six facts Séance reads from GitHub. `value` is null until a repository is loaded. */
export function stageOneFacts(v: VitalSigns | null): FactBox[] {
  const license = v === null ? null : licenseState(v.metadata.license);
  return [
    { label: "Stars", sub: "current count", value: v === null ? null : count(v.metadata.stars) },
    { label: "Forks", sub: "current count", value: v === null ? null : count(v.metadata.forks) },
    { label: "Created", sub: "date, or Unknown", value: v === null ? null : day(v.metadata.createdAt) },
    { label: "Last pushed", sub: "date, or Unknown", value: v === null ? null : day(v.metadata.pushedAt) },
    {
      label: "License",
      sub: "id, or Unknown",
      value: v === null ? null : license === "none" ? "None found" : license === "unclear" ? "Unidentified" : (v.metadata.license?.spdxId ?? UNKNOWN),
    },
    { label: "Archived", sub: "yes or no", value: v === null ? null : v.archived ? "Yes" : "No" },
  ];
}

export type EvidenceBox = { label: string; line: string | null };

const README_SIGNAL_TEXT: Record<VitalSigns["readmeSignal"], string> = {
  none: "README: no warning sign",
  deprecated: "README says deprecated",
  moved: "README says it moved",
  "seeking-maintainer": "README seeks a maintainer",
};

function releaseText(v: VitalSigns): string {
  if (v.lastReleaseDate !== null) return day(v.lastReleaseDate);
  return v.unavailableSignals.includes("release") ? "unknown" : "none";
}

/** Stage 2: the six kinds of evidence, each with this repository's own measured value. */
export function conditionEvidence(v: VitalSigns | null): EvidenceBox[] {
  const labels = ["Commits and releases", "Contributor activity", "Issues and pull requests", "Archived state", "Docs and maintenance notes", "Signs it is complete"];
  if (v === null) return labels.map((label) => ({ label, line: null }));
  const lines: string[] = [
    v.lastRealCommitDate === null ? `no person commit found · release ${releaseText(v)}` : `commit ${day(v.lastRealCommitDate)} · release ${releaseText(v)}`,
    v.distinctContributors12m === null ? "authors in 12 months: unknown" : `${v.distinctContributors12m} authors in the last 12 months`,
    `${v.percentUnansweredIssues === null ? "unanswered: unknown" : `${Math.round(v.percentUnansweredIssues)}% unanswered`} · ${v.backlog.openPullRequests} PRs open`,
    v.archived ? "Archived by the owner" : "Not archived",
    v.readme === null ? "no README found" : README_SIGNAL_TEXT[v.readmeSignal],
    "Séance cannot judge this. The AI does.",
  ];
  return labels.map((label, i) => ({ label, line: lines[i] ?? null }));
}

/** Stage 2: Séance's own rule-based reading, labelled a starting hypothesis by the scene. */
export function rulesReading(v: VitalSigns | null): string | null {
  return v === null ? null : v.status;
}

export type ReadingRow = { name: string; hint: string; reading: string | null; read: boolean };

function manifestReading(deps: OwnDependenciesReport | null | undefined): { reading: string; read: boolean } {
  if (deps === null || deps === undefined) return { reading: "not read", read: false };
  switch (deps.state) {
    case "ready":
      return { reading: `read ${deps.format ?? "manifest"}: ${deps.runtimeCount} runtime, ${deps.devCount} dev`, read: true };
    case "no-manifest":
      return { reading: "none found at the root", read: true };
    case "unreadable":
      return { reading: "found, but unreadable", read: false };
    case "unavailable":
      return { reading: "unknown: GitHub did not answer", read: false };
  }
}

/**
 * Stage 3: the six places an archaeologist looks, with what Séance itself read. `read` is true only for what Séance
 * opened. The folder tree and the source code are never read by Séance, and the rows say so.
 */
export function archaeologyRows(v: VitalSigns | null, deps: OwnDependenciesReport | null | undefined): ReadingRow[] {
  const names: [string, string][] = [
    ["README and docs", "start here"],
    ["Manifests and lockfiles", "start here"],
    ["Directory structure", "then"],
    ["Source and key modules", "then, where relevant"],
    ["Tests, CI and build files", "only if useful"],
    ["History and releases", "only if useful"],
  ];
  if (v === null) return names.map(([name, hint]) => ({ name, hint, reading: null, read: false }));
  const manifest = manifestReading(deps);
  const readings: { reading: string; read: boolean }[] = [
    v.readme === null ? { reading: "no README found", read: true } : { reading: `read ${count(v.readme.text.length)} characters${v.readme.truncated ? ", cut at 6,000" : ""}`, read: true },
    manifest,
    { reading: "not read by Séance", read: false },
    { reading: "not read by Séance", read: false },
    { reading: v.ciStatus === "unknown" ? "CI unknown (GitHub Actions only)" : `CI on the default branch: ${v.ciStatus}`, read: v.ciStatus !== "unknown" },
    { reading: `${v.samples.commits} commits sampled · release ${releaseText(v)}`, read: true },
  ];
  return names.map(([name, hint], i) => ({ name, hint, reading: readings[i]?.reading ?? null, read: readings[i]?.read ?? false }));
}

/** Stage 3, in the detail panel: the package names Séance read, with the version as written, and how many were left out. */
export function dependencyNames(deps: OwnDependenciesReport | null | undefined, max = 12): { names: string[]; more: number } | null {
  if (deps === null || deps === undefined || deps.state !== "ready") return null;
  const names = deps.rows.slice(0, max).map((r) => `${r.name} ${r.requested}`.trim());
  return { names, more: Math.max(0, deps.runtimeCount - names.length) };
}
