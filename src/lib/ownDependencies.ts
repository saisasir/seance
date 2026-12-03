import { z } from "zod";
import { registryUrl, validVersion } from "./ecosystem";
import type { ManifestPackage } from "./manifest/types";
// The repository's own dependency list, shown in the ecosystem record. Pure: it reads only what the service fetched.
// Rules and honesty notes: .kiro/specs/own-dependencies.

export const MAX_OWN_ROWS = 25;
const TEXT_LIMIT = 240;

export const DEP_STATES = ["ready", "no-manifest", "unreadable", "unavailable"] as const;
export type DepState = (typeof DEP_STATES)[number];
export const ROW_STATUSES = ["current", "behind", "range", "unknown", "private"] as const;
export type RowStatus = (typeof ROW_STATUSES)[number];
export const ADVISORY_STATES = ["none", "found", "unknown", "not-checked"] as const;
export type AdvisoryState = (typeof ADVISORY_STATES)[number];

const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

export const ownDependencyRowSchema = z.object({
  ecosystem: z.enum(["NPM", "PYPI"]),
  name: z.string().min(1).max(214),
  requested: z.string().max(300),
  installed: z.string().max(100).nullable(),
  latest: z.string().max(100).nullable(),
  status: z.enum(ROW_STATUSES),
  advisories: z.object({ state: z.enum(ADVISORY_STATES), count: count.nullable() }),
  recommendation: z.string().max(TEXT_LIMIT),
  /** A registry page built from the validated name. Null for a private row or a name that cannot be linked. */
  url: z.string().regex(/^https:\/\/(www\.npmjs\.com\/package\/|pypi\.org\/project\/)[^\s]{1,200}$/).nullable(),
});
export type OwnDependencyRow = z.infer<typeof ownDependencyRowSchema>;

export const ownDependenciesReportSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  checkedAt: isoDate,
  state: z.enum(DEP_STATES),
  /** True when every request that was made got an answer (a reply or a 404). */
  complete: z.boolean(),
  format: z.string().max(40).nullable(),
  /** Runtime packages the manifest lists (before the row cap). */
  runtimeCount: count,
  /** Dev packages the manifest lists. They are counted, not checked. */
  devCount: count,
  /** Runtime packages past the row cap, which were not shown or looked up. */
  skipped: count,
  rows: z.array(ownDependencyRowSchema).max(MAX_OWN_ROWS),
  counts: z.object({ current: count, behind: count, range: count, unknown: count, private: count, withAdvisories: count }),
});
export type OwnDependenciesReport = z.infer<typeof ownDependenciesReportSchema>;

/** What the registry said for one package: its default version (normally the latest stable release), or that it did not answer. */
export type LatestAnswer = { status: "ok"; version: string | null } | { status: "not-found" } | { status: "unavailable" };

export type OwnInput = {
  owner: string;
  repo: string;
  now: Date;
  state: DepState;
  format: string | null;
  /** Runtime packages in the order the parser gave them. */
  packages: readonly ManifestPackage[];
  devCount: number;
  /** Keyed by `keyOf`. Only the public packages among the first MAX_OWN_ROWS are present. */
  latest: ReadonlyMap<string, LatestAnswer>;
  /** Keyed by `advisoryKeyOf`: OSV's count for the exact installed version, or null when the request failed. */
  advisories: ReadonlyMap<string, number | null>;
  /** False when any request was not answered, so the answer is not cached. */
  complete: boolean;
};

export const keyOf = (ecosystem: string, name: string): string => `${ecosystem}:${name}`;
export const advisoryKeyOf = (ecosystem: string, name: string, version: string): string => `${ecosystem}:${name}@${version}`;

/** One plain line, cut to the limit with an ellipsis so the sentence still ends cleanly. */
function plain(s: string): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > TEXT_LIMIT ? `${one.slice(0, TEXT_LIMIT - 1)}…` : one;
}

/** An installed version counts only when it is an exact, valid version. A range is never an installed version. */
const exactInstalled = (p: ManifestPackage): string | null => (p.installed !== null && validVersion(p.installed) ? p.installed : null);

function latestOf(answer: LatestAnswer | undefined): string | null {
  return answer?.status === "ok" && answer.version !== null && validVersion(answer.version) ? answer.version : null;
}

function rowFor(p: ManifestPackage, input: OwnInput): OwnDependencyRow {
  const base = { ecosystem: p.ecosystem, name: p.name, requested: p.requested };
  if (p.privateOrLocal) {
    return {
      ...base,
      installed: null,
      latest: null,
      status: "private",
      advisories: { state: "not-checked", count: null },
      recommendation: "Not looked up: a local, linked or non-registry spec. It was not sent to any service.",
      url: null,
    };
  }
  const answer = input.latest.get(keyOf(p.ecosystem, p.name));
  const latest = latestOf(answer);
  const installed = exactInstalled(p);
  const url = registryUrl(p.ecosystem, p.name);

  // Advisories: only for an exact installed version.
  let advisories: OwnDependencyRow["advisories"] = { state: "not-checked", count: null };
  let advisoryText = "";
  if (installed !== null) {
    const found = input.advisories.get(advisoryKeyOf(p.ecosystem, p.name, installed));
    if (found === undefined || found === null) {
      advisories = { state: "unknown", count: null };
      advisoryText = "Advisories unknown: the OSV request failed.";
    } else if (found === 0) {
      advisories = { state: "none", count: 0 };
      advisoryText = "No advisories found for the installed version in OSV.";
    } else {
      advisories = { state: "found", count: found };
      advisoryText = `${found} known advisor${found === 1 ? "y" : "ies"} on the installed version in OSV. Read them before you rely on it.`;
    }
  }

  if (latest === null) {
    const text =
      answer?.status === "not-found"
        ? "The registry does not list this package, so its default version is unknown. Check the name."
        : "The registry did not answer, so the default version is unknown. Reload in a few minutes.";
    return { ...base, installed, latest: null, status: "unknown", advisories, recommendation: plain(`${text} ${advisoryText}`.trim()), url };
  }
  if (installed === null) {
    const rangeText = `Declared as a range, so the installed version is unknown. The registry's default version is ${latest}.`;
    return { ...base, installed: null, latest, status: "range", advisories, recommendation: plain(rangeText), url };
  }
  if (installed === latest) {
    return { ...base, installed, latest, status: "current", advisories, recommendation: plain(`The installed version is the registry's default version. ${advisoryText}`.trim()), url };
  }
  const behind = `Installed ${installed}, the registry's default version is ${latest}. Upgrade and run your tests if the project allows it. This check does not say how far behind it is.`;
  return { ...base, installed, latest, status: "behind", advisories, recommendation: plain(`${behind} ${advisoryText}`.trim()), url };
}

/** Builds the report. Pure and total: any input gives a report that passes the schema. */
export function buildOwnDependencies(input: OwnInput): OwnDependenciesReport {
  const shown = input.packages.slice(0, MAX_OWN_ROWS);
  const rows = shown.map((p) => rowFor(p, input));
  const counts = { current: 0, behind: 0, range: 0, unknown: 0, private: 0, withAdvisories: 0 };
  for (const r of rows) {
    counts[r.status] += 1;
    if (r.advisories.state === "found") counts.withAdvisories += 1;
  }
  return {
    owner: input.owner,
    repo: input.repo,
    checkedAt: input.now.toISOString(),
    state: input.state,
    complete: input.complete,
    format: input.format,
    runtimeCount: input.packages.length,
    devCount: input.devCount,
    skipped: input.packages.length - rows.length,
    rows,
    counts,
  };
}

/** The packages the service must look up: public ones among the first MAX_OWN_ROWS. */
export function packagesToLookUp(packages: readonly ManifestPackage[]): ManifestPackage[] {
  return packages.slice(0, MAX_OWN_ROWS).filter((p) => !p.privateOrLocal);
}