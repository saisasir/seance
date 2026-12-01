import { z } from "zod";
import type { DepsDevAdvisory, DepsDevPackage, DepsDevProject, DepsDevVersion } from "./schemas";

// The ecosystem record: what package registries and the OpenSSF Scorecard say about a repository's published packages.
// Pure: it reads only what the clients fetched. See .kiro/specs/ecosystem-record.

export const REGISTRY_SYSTEMS = ["NPM", "PYPI", "CARGO", "GO", "MAVEN", "NUGET", "RUBYGEMS"] as const;
export type RegistrySystem = (typeof REGISTRY_SYSTEMS)[number];

export const MAX_PACKAGES = 3;
export const MAX_ADVISORIES_PER_PACKAGE = 5;
export const MAX_ADVISORIES_TOTAL = 8;
export const STALE_CONCERN_DAYS = 730;
export const STALE_NOTE_DAYS = 365;
export const WIDE_USE_DOWNLOADS = 100_000;
export const LOW_SCORECARD = 4;
const TEXT_LIMIT = 200;
const DAY_MS = 86_400_000;

// ---- Validation of names that come from a registry ----

const NAME = /^[A-Za-z0-9@_][\w.@/~:+-]{0,213}$/;
// Both start with a letter or digit, so neither can be "." or "..", which a URL path would resolve away.
const VERSION = /^\w[\w.+~:!-]{0,99}$/;
export const ADVISORY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

/** A package name that is safe to put in a URL path. No empty segment and no "." or ".." segment. */
export function validPackageName(name: string): boolean {
  return NAME.test(name) && name.split("/").every((s) => s !== "" && s !== "." && s !== "..");
}
export const validVersion = (v: string): boolean => VERSION.test(v);
export const validAdvisoryId = (id: string): boolean => ADVISORY_ID.test(id);
export const isRegistrySystem = (s: string): s is RegistrySystem => (REGISTRY_SYSTEMS as readonly string[]).includes(s);

/** The registry page of a package, built from a validated name. Null for Maven, which has no single page. */
export function registryUrl(system: RegistrySystem, name: string): string | null {
  if (!validPackageName(name)) return null;
  switch (system) {
    case "NPM":
      return `https://www.npmjs.com/package/${name}`;
    case "PYPI":
      return `https://pypi.org/project/${name}/`;
    case "CARGO":
      return `https://crates.io/crates/${name}`;
    case "NUGET":
      return `https://www.nuget.org/packages/${name}`;
    case "RUBYGEMS":
      return `https://rubygems.org/gems/${name}`;
    case "GO":
      return `https://pkg.go.dev/${name}`;
    case "MAVEN":
      return null;
  }
}

export const osvUrl = (id: string): string | null => (validAdvisoryId(id) ? `https://osv.dev/vulnerability/${id}` : null);

// ---- What the clients fetched ----

/** A network answer. A 404 ("not known there") is a fact, a failure is not, and the two are never mixed up. */
export type Fetched<T> = { status: "ok"; value: T } | { status: "not-found" } | { status: "unavailable" };

export type PackageRef = { system: RegistrySystem; name: string };

/** The order in which registries are listed after the name match: the ones people install from first. */
export const SYSTEM_PRIORITY: readonly RegistrySystem[] = ["NPM", "PYPI", "CARGO", "RUBYGEMS", "NUGET", "MAVEN", "GO"];

/** The last path segment, lowercased: "@scope/widget" and "github.com/acme/widget" both give "widget". */
const baseName = (name: string): string => (name.split("/").pop() ?? name).toLowerCase();

/**
 * Which of the packages deps.dev maps to a repository are listed first. deps.dev also maps packages that were built
 * from forks and copies, so the first three it lists are often not the repository's own. This puts, in order:
 * 1. a package whose whole name is the repository name (for example npm "co" for tj/co),
 * 2. a package whose last path segment is the repository name,
 * 3. everything else.
 * Within a group the order is npm, PyPI, Cargo, RubyGems, NuGet, Maven, Go, then deps.dev's own order.
 * Go module paths that differ only in letter case are one package. The result has no duplicates.
 */
export function rankPackages(refs: readonly PackageRef[], repoName: string): PackageRef[] {
  const seen = new Set<string>();
  const unique: PackageRef[] = [];
  for (const ref of refs) {
    const id = `${ref.system}\u0000${ref.system === "GO" ? ref.name.toLowerCase() : ref.name}`;
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(ref);
  }
  const want = repoName.toLowerCase();
  const group = (r: PackageRef): number => (r.name.toLowerCase() === want ? 0 : baseName(r.name) === want ? 1 : 2);
  const score = (r: PackageRef): number => group(r) * 10 + SYSTEM_PRIORITY.indexOf(r.system);
  return unique
    .map((ref, index) => ({ ref, index }))
    .sort((a, b) => score(a.ref) - score(b.ref) || a.index - b.index)
    .map((x) => x.ref);
}

export type RawPackage = {
  ref: PackageRef;
  package: Fetched<DepsDevPackage>;
  /** The version deps.dev marks as the default. Null when none is marked. */
  latestVersion: string | null;
  version: Fetched<DepsDevVersion>;
  /** The advisories whose details were requested, in order. */
  advisories: { id: string; detail: Fetched<DepsDevAdvisory> }[];
  /** Null when the system has no downloads source (everything except npm). */
  downloads: Fetched<number> | null;
};

export type EcosystemRaw = {
  project: Fetched<DepsDevProject>;
  /** The packages deps.dev maps to the repository. `total` counts them all, `refs` holds the ones looked up. */
  mapped: Fetched<{ total: number }>;
  packages: RawPackage[];
};

// ---- The record ----

export const SOURCE_STATES = ["answered", "not-found", "unavailable", "not-applicable"] as const;
export type SourceState = (typeof SOURCE_STATES)[number];

export const SIGNAL_IDS = ["deprecated", "advisories", "stale", "license", "wide-use", "scorecard-maintained", "scorecard-low"] as const;
export const LEVELS = ["concerns", "none-found", "unknown"] as const;

const sourceState = z.enum(SOURCE_STATES);
const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const text = z.string().max(TEXT_LIMIT);

const signalSchema = z.object({ id: z.enum(SIGNAL_IDS), kind: z.enum(["concern", "note"]), text: z.string().min(1).max(300) });
export type EcosystemSignal = z.infer<typeof signalSchema>;

const advisorySchema = z.object({
  id: z.string().regex(ADVISORY_ID),
  url: z.string().regex(/^https:\/\/osv\.dev\/vulnerability\/[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/),
  title: text.nullable(),
  aliases: z.array(z.string().max(100)).max(5),
  severity: z.number().min(0).max(10).nullable(),
});

const registryLink = z
  .string()
  .regex(/^https:\/\/(?:www\.npmjs\.com\/package|pypi\.org\/project|crates\.io\/crates|www\.nuget\.org\/packages|rubygems\.org\/gems|pkg\.go\.dev)\/[\w.@/~:+-]+$/);

export const ecosystemPackageSchema = z.object({
  system: z.enum(REGISTRY_SYSTEMS),
  name: z.string().min(1).max(214),
  registryUrl: registryLink.nullable(),
  latestVersion: z.string().max(100).nullable(),
  publishedAt: isoDate.nullable(),
  ageDays: count.nullable(),
  versionCount: count.nullable(),
  deprecated: z.boolean().nullable(),
  deprecatedReason: text.nullable(),
  /** Null: unknown. An empty list: deps.dev answered and lists none. */
  licenses: z.array(z.string().max(100)).max(10).nullable(),
  /** Null: unknown. 0: deps.dev answered and lists none. */
  advisoryCount: count.nullable(),
  advisories: z.array(advisorySchema).max(MAX_ADVISORIES_PER_PACKAGE),
  weeklyDownloads: count.nullable(),
  signals: z.array(signalSchema).max(8),
  level: z.enum(LEVELS),
  sources: z.object({ package: sourceState, version: sourceState, downloads: sourceState }),
});
export type EcosystemPackage = z.infer<typeof ecosystemPackageSchema>;

export const ecosystemReportSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  checkedAt: isoDate,
  /** True when every request that was made got an answer (a reply or a 404). */
  complete: z.boolean(),
  sources: z.object({ scorecard: sourceState, packages: sourceState }),
  scorecard: z
    .object({
      overall: z.number().min(0).max(10).nullable(),
      date: isoDate.nullable(),
      checks: z.array(z.object({ name: z.string().max(60), score: z.number().min(0).max(10).nullable() })).max(30),
    })
    .nullable(),
  scorecardSignals: z.array(signalSchema).max(4),
  /** All packages deps.dev maps to the repository, of which at most 3 are listed. Null: unknown. */
  packagesMapped: count.nullable(),
  packages: z.array(ecosystemPackageSchema).max(MAX_PACKAGES),
});
export type EcosystemReport = z.infer<typeof ecosystemReportSchema>;

// ---- Building it ----

const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const clean = (s: string, n = TEXT_LIMIT) => cap(oneLine(s), n);

const stateOf = (f: Fetched<unknown>): SourceState => (f.status === "ok" ? "answered" : f.status);

function isoOrNull(value: string | undefined): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function buildPackage(p: RawPackage, now: Date, advisoryBudget: number): EcosystemPackage {
  const pkg = p.package.status === "ok" ? p.package.value : null;
  const ver = p.version.status === "ok" ? p.version.value : null;
  const latest = p.latestVersion !== null && validVersion(p.latestVersion) ? p.latestVersion : null;
  const entry = latest === null ? null : (pkg?.versions?.find((v) => v.versionKey.version === latest) ?? null);

  const publishedAt = isoOrNull(ver?.publishedAt ?? entry?.publishedAt);
  const ageDays = publishedAt === null ? null : Math.max(0, Math.floor((now.getTime() - Date.parse(publishedAt)) / DAY_MS));

  const deprecated = ver ? ver.isDeprecated === true : entry ? entry.isDeprecated === true : null;
  const reasonRaw = ver ? ver.deprecatedReason : entry?.deprecatedReason;
  const deprecatedReason = deprecated === true && reasonRaw ? clean(reasonRaw) : null;

  const licenses = ver ? (ver.licenses ?? []).map((l) => clean(l, 100)).filter((l) => l !== "").slice(0, 10) : null;

  // Every advisory deps.dev lists counts, including one whose ID is unusable for a link. Only the usable ones are shown.
  const allIds = ver ? (ver.advisoryKeys ?? []).map((k) => k.id).filter((id) => id !== "") : null;
  const advisoryCount = allIds === null ? null : new Set(allIds).size;

  const shown = p.advisories
    .filter((a) => validAdvisoryId(a.id))
    .slice(0, Math.min(MAX_ADVISORIES_PER_PACKAGE, Math.max(0, advisoryBudget)))
    .map((a) => {
      const d = a.detail.status === "ok" ? a.detail.value : null;
      return {
        id: a.id,
        url: osvUrl(a.id) as string,
        title: d?.title ? clean(d.title) : null,
        aliases: (d?.aliases ?? []).filter((x) => x.length <= 100).slice(0, 5),
        severity: d?.cvss3Score === undefined || d.cvss3Score < 0 || d.cvss3Score > 10 ? null : d.cvss3Score,
      };
    });

  const weeklyDownloads = p.downloads?.status === "ok" ? p.downloads.value : null;
  const versionCount = pkg?.versions?.length ?? null;

  // ---- Signals, in the order of the spec ----
  const signals: EcosystemSignal[] = [];
  if (deprecated === true) {
    signals.push({ id: "deprecated", kind: "concern", text: `The latest version${latest ? ` (${latest})` : ""} is marked deprecated.` });
  }
  if (advisoryCount !== null && advisoryCount > 0) {
    const severities = shown.flatMap((a) => (a.severity === null ? [] : [a.severity]));
    const worst = severities.length > 0 ? ` The highest severity among those with details is ${Math.max(...severities)} of 10.` : "";
    signals.push({
      id: "advisories",
      kind: "concern",
      text: `The latest version has ${plural(advisoryCount, "known security advisory", "known security advisories")}.${worst}`,
    });
  }
  if (ageDays !== null && ageDays >= STALE_NOTE_DAYS) {
    signals.push({
      id: "stale",
      kind: ageDays >= STALE_CONCERN_DAYS ? "concern" : "note",
      text: `The latest version was published ${plural(ageDays, "day", "days")} ago.`,
    });
  }
  if (licenses !== null && licenses.length === 0) {
    signals.push({ id: "license", kind: "note", text: "deps.dev lists no license for the latest version." });
  } else if (licenses?.some((l) => l.toLowerCase() === "non-standard")) {
    signals.push({ id: "license", kind: "note", text: "The license of the latest version is non-standard." });
  }
  const used = deprecated === true || (advisoryCount ?? 0) > 0 || (ageDays ?? 0) >= STALE_CONCERN_DAYS;
  if (weeklyDownloads !== null && weeklyDownloads >= WIDE_USE_DOWNLOADS && used) {
    signals.push({
      id: "wide-use",
      kind: "concern",
      text: `It has ${plural(weeklyDownloads, "download", "downloads")} a week, so a problem here reaches many projects.`,
    });
  }

  const answered = p.package.status === "ok" && p.version.status === "ok";
  const level = signals.some((s) => s.kind === "concern") ? "concerns" : answered ? "none-found" : "unknown";

  return {
    system: p.ref.system,
    name: p.ref.name,
    registryUrl: registryUrl(p.ref.system, p.ref.name),
    latestVersion: latest,
    publishedAt,
    ageDays,
    versionCount,
    deprecated,
    deprecatedReason,
    licenses,
    advisoryCount,
    advisories: shown,
    weeklyDownloads,
    signals,
    level,
    sources: { package: stateOf(p.package), version: stateOf(p.version), downloads: p.downloads === null ? "not-applicable" : stateOf(p.downloads) },
  };
}

function buildScorecard(project: Fetched<DepsDevProject>): { scorecard: EcosystemReport["scorecard"]; signals: EcosystemSignal[] } {
  const sc = project.status === "ok" ? project.value.scorecard : null;
  if (!sc) return { scorecard: null, signals: [] };

  const overall = sc.overallScore === undefined || sc.overallScore < 0 || sc.overallScore > 10 ? null : sc.overallScore;
  const checks = (sc.checks ?? []).slice(0, 30).map((c) => ({
    name: clean(c.name, 60),
    // A negative score means the check did not run. It is unknown, never zero.
    score: c.score < 0 || c.score > 10 ? null : c.score,
  }));

  const signals: EcosystemSignal[] = [];
  const maintained = checks.find((c) => c.name === "Maintained");
  if (maintained && maintained.score === 0) {
    signals.push({ id: "scorecard-maintained", kind: "concern", text: "The OpenSSF Scorecard rates the Maintained check 0 of 10." });
  }
  if (overall !== null && overall < LOW_SCORECARD) {
    signals.push({ id: "scorecard-low", kind: "note", text: `The OpenSSF Scorecard overall score is ${overall} of 10.` });
  }
  return { scorecard: { overall, date: isoOrNull(sc.date), checks }, signals };
}

export function buildEcosystemRecord(repo: { owner: string; repo: string }, raw: EcosystemRaw, now: Date): EcosystemReport {
  const { scorecard, signals: scorecardSignals } = buildScorecard(raw.project);

  // Only the packages that are shown count, for the advisory budget and for "complete" alike.
  const listed = raw.packages.slice(0, MAX_PACKAGES);
  let budget = MAX_ADVISORIES_TOTAL;
  const packages = listed.map((p) => {
    const built = buildPackage(p, now, budget);
    budget -= built.advisories.length;
    return built;
  });

  const everyFetched: Fetched<unknown>[] = [
    raw.project,
    raw.mapped,
    ...listed.flatMap((p) => [p.package, p.version, ...(p.downloads ? [p.downloads] : []), ...p.advisories.map((a) => a.detail)]),
  ];

  return {
    owner: repo.owner,
    repo: repo.repo,
    checkedAt: now.toISOString(),
    complete: everyFetched.every((f) => f.status !== "unavailable"),
    sources: { scorecard: stateOf(raw.project), packages: stateOf(raw.mapped) },
    scorecard,
    scorecardSignals,
    packagesMapped: raw.mapped.status === "ok" ? raw.mapped.value.total : raw.mapped.status === "not-found" ? 0 : null,
    packages,
  };
}
