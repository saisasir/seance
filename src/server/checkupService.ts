import "server-only";
import { countClasses, CHECKUP_LIMITS, rowKey, type CheckupErrorCode, type CheckupEvent, type CheckupRow } from "@/lib/checkup";
import { mapWithLimit } from "@/lib/concurrency";
import type { Fetched } from "@/lib/ecosystem";
import { validAdvisoryId, validPackageName, validVersion } from "@/lib/ecosystem";
import { parseManifest, parseManifestFiles } from "@/lib/manifest";
import { MAX_PACKAGES, type ManifestError, type ManifestPackage, type ParsedManifest } from "@/lib/manifest/types";
import { parseRepoUrl } from "@/lib/repoUrl";
import { repoFullName, type DepsDevPackage, type DepsDevVersion } from "@/lib/schemas";
import { riskRank, triage, type AdvisoryFact, type DeepFacts, type PackageFacts, type Severity } from "@/lib/triage";
import type { CommunityService } from "./communityService";
import type { DepsDevClient } from "./depsDev";
import type { FetchFn, GitHubClient } from "./github";
import { ROOT_FILE_NAMES, type RootFileName } from "./github";
import type { NpmDownloadsClient } from "./npmDownloads";
import type { OsvClient, OsvFound, OsvQuery } from "./osv";
import { RegistryError } from "./registryHttp";
import type { VitalsService } from "./vitalsService";

// The dependency check-up: manifest in, one triaged row per package out, as a stream of events.
// See .kiro/specs/dependency-checkup. Every network source is optional: a failed one makes its facts unknown.

export type { FetchFn };
export type CheckupInput =
  | { kind: "manifest"; text: string; filename?: string; includeDev: boolean }
  | { kind: "github"; url: string; includeDev: boolean }
  | { kind: "packages"; packages: { ecosystem: "NPM" | "PYPI"; name: string; version: string | null }[] };

export type CheckupService = { scan(input: CheckupInput, signal: AbortSignal): AsyncGenerator<CheckupEvent, void, void> };

export type CheckupServiceDeps = {
  depsDev: DepsDevClient;
  osv: OsvClient;
  npm: NpmDownloadsClient;
  github: Pick<GitHubClient, "fetchRootFile">;
  vitals: VitalsService;
  community: Pick<CommunityService, "getCommunity">;
  now?: () => number;
  log?: (message: string) => void;
  /** Stop starting new work after this long. The route allows 60 seconds. */
  deadlineMs?: number;
};

const DAY_MS = 86_400_000;
const SEVERITY_ORDER: readonly Severity[] = ["low", "medium", "high", "critical"];
const IDS_PER_PACKAGE_FOR_SEVERITY = 3;

const errorCodeOf = (e: ManifestError): CheckupErrorCode => e.code;

/** Takes the highest of the severities that are known. */
function highest(list: readonly (Severity | null)[]): Severity | null {
  let best = -1;
  for (const s of list) if (s !== null) best = Math.max(best, SEVERITY_ORDER.indexOf(s));
  return best < 0 ? null : (SEVERITY_ORDER[best] as Severity);
}

/** Combines the results of parsing separate groups of files (npm files, pyproject.toml, requirements.txt). */
function mergeParsed(parts: readonly ParsedManifest[]): ParsedManifest {
  const seen = new Set<string>();
  const packages: ManifestPackage[] = [];
  const devPackages: ManifestPackage[] = [];
  let skipped = 0;
  let ignored = 0;
  for (const p of parts) {
    skipped += p.skipped;
    ignored += p.ignored;
    for (const [list, target] of [[p.packages, packages], [p.devPackages, devPackages]] as const) {
      for (const pkg of list) {
        const key = `${pkg.ecosystem}\u0000${pkg.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        target.push(pkg);
      }
    }
  }
  const kept = packages.slice(0, MAX_PACKAGES);
  skipped += packages.length - kept.length;
  return { format: parts[0]?.format ?? "package.json", packages: kept, skipped, devPackages: devPackages.slice(0, MAX_PACKAGES), ignored };
}

/** A manifest to scan. `format` is a file format, or "share link". */
type Resolved = Omit<ParsedManifest, "format"> & { format: string };

type Fast = {
  pkg: ManifestPackage;
  registry: PackageFacts["registry"];
  latest: string | null;
  daysSinceLatestRelease: number | null;
  deprecatedLatest: boolean | null;
  deprecatedInstalled: boolean | null;
  repo: string | null;
  repoVerified: boolean;
  maintained: number | null;
  downloads: number | null;
};

type Prepared = { fast: Fast; facts: PackageFacts; advisoryIds: string[] };

export function createCheckupService(deps: CheckupServiceDeps): CheckupService {
  const { depsDev, osv, npm, github, vitals, community, now = Date.now, log = console.warn, deadlineMs = 45_000 } = deps;

  /** A RegistryError gives the fallback and one safe log line. Anything else is a bug and is thrown. */
  async function soft<T>(source: string, fallback: T, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof RegistryError)) throw e;
      log(`checkup: ${source} unavailable code=${e.code} status=${e.status ?? "none"}`);
      return fallback;
    }
  }

  function daysSince(iso: string | undefined): number | null {
    if (iso === undefined) return null;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? Math.max(0, Math.floor((now() - t) / DAY_MS)) : null;
  }

  function sourceRepoOf(v: DepsDevVersion): { repo: string; verified: boolean } | null {
    for (const related of v.relatedProjects ?? []) {
      if (related.relationType !== "SOURCE_REPO") continue;
      const id = related.projectKey.id;
      if (!id.startsWith("github.com/")) continue;
      const name = id.slice("github.com/".length);
      if (repoFullName.safeParse(name).success) return { repo: name, verified: related.relationProvenance !== undefined && related.relationProvenance !== "UNVERIFIED_METADATA" };
    }
    return null;
  }

  /** deps.dev, the Scorecard and npm downloads for one package. Never sends a private or local package anywhere. */
  async function fastCheck(pkg: ManifestPackage): Promise<Fast> {
    const empty: Fast = { pkg, registry: "unavailable", latest: null, daysSinceLatestRelease: null, deprecatedLatest: null, deprecatedInstalled: null, repo: null, repoVerified: false, maintained: null, downloads: null };
    if (pkg.privateOrLocal || !validPackageName(pkg.name)) return { ...empty, registry: "known" };
    const fetched: Fetched<DepsDevPackage> = await soft<Fetched<DepsDevPackage>>("deps.dev", { status: "unavailable" }, () => depsDev.getPackage(pkg.ecosystem, pkg.name));
    if (fetched.status !== "ok") return { ...empty, registry: fetched.status === "not-found" ? "not-found" : "unavailable" };
    const versions = fetched.value.versions ?? [];
    const latestEntry = versions.find((v) => v.isDefault === true);
    const latest = latestEntry && validVersion(latestEntry.versionKey.version) ? latestEntry.versionKey.version : null;
    const installedEntry = pkg.installed === null ? undefined : versions.find((v) => v.versionKey.version === pkg.installed);
    const deprecatedLatest = latestEntry ? latestEntry.isDeprecated === true : null;
    const deprecatedInstalled = pkg.installed === null ? deprecatedLatest : installedEntry ? installedEntry.isDeprecated === true : null;

    let repo: { repo: string; verified: boolean } | null = null;
    if (latest !== null) {
      const v = await soft<Fetched<DepsDevVersion>>("deps.dev", { status: "unavailable" }, () => depsDev.getVersion(pkg.ecosystem, pkg.name, latest));
      if (v.status === "ok") repo = sourceRepoOf(v.value);
    }
    const [maintained, downloads] = await Promise.all([
      repo === null
        ? Promise.resolve(null)
        : soft<number | null>("deps.dev", null, async () => {
            const [owner, name] = repo!.repo.split("/") as [string, string];
            const project = await depsDev.getProject(owner, name);
            if (project.status !== "ok") return null;
            const check = project.value.scorecard?.checks?.find((c) => c.name === "Maintained");
            return check && check.score >= 0 ? check.score : null;
          }),
      pkg.ecosystem === "NPM"
        ? soft<number | null>("npm", null, async () => {
            const d = await npm.getWeekly(pkg.name);
            return d.status === "ok" ? d.value : null;
          })
        : Promise.resolve(null),
    ]);
    return {
      pkg,
      registry: "known",
      latest,
      daysSinceLatestRelease: daysSince(latestEntry?.publishedAt),
      deprecatedLatest,
      deprecatedInstalled,
      repo: repo?.repo ?? null,
      repoVerified: repo?.verified ?? false,
      maintained,
      downloads,
    };
  }

  /** The whole chunk's OSV queries go out together. Severity lookups share a per-scan budget. */
  async function prepareChunk(fasts: Fast[], severityBudget: { left: number }): Promise<Prepared[]> {
    const queries: OsvQuery[] = [];
    const slots = new Map<string, number>();
    const want = (pkg: ManifestPackage, version: string | null): number | null => {
      if (pkg.privateOrLocal || version === null) return null;
      const key = `${pkg.ecosystem}\u0000${pkg.name}\u0000${version}`;
      const have = slots.get(key);
      if (have !== undefined) return have;
      slots.set(key, queries.length);
      queries.push({ ecosystem: pkg.ecosystem, name: pkg.name, version });
      return queries.length - 1;
    };
    const plan = fasts.map((f) => {
      const checked = f.pkg.installed ?? f.latest;
      return { checked: want(f.pkg, checked), latest: f.pkg.installed !== null && f.latest !== null ? want(f.pkg, f.latest) : null };
    });
    const answers = queries.length === 0 ? [] : await osv.queryBatch(queries);

    async function asFact(slot: number | null): Promise<{ fact: AdvisoryFact; ids: string[] }> {
      const found: OsvFound | null | undefined = slot === null ? null : answers[slot];
      if (found === null || found === undefined) return { fact: { state: "unknown" }, ids: [] };
      if (found.count === 0) return { fact: { state: "none" }, ids: [] };
      const severities: (Severity | null)[] = [];
      for (const id of found.ids.slice(0, IDS_PER_PACKAGE_FOR_SEVERITY)) {
        if (severityBudget.left <= 0) break;
        severityBudget.left -= 1;
        severities.push(await soft<Severity | null>("osv.dev", null, () => osv.getSeverity(id)));
      }
      return { fact: { state: "found", count: found.count, severity: highest(severities) }, ids: found.ids.filter(validAdvisoryId) };
    }

    const out: Prepared[] = [];
    for (let i = 0; i < fasts.length; i++) {
      const f = fasts[i] as Fast;
      const p = plan[i] as (typeof plan)[number];
      const installedKnown = f.pkg.installed !== null;
      const checked = await asFact(p.checked);
      let latest: AdvisoryFact = checked.fact;
      if (installedKnown) {
        if (f.latest === null) latest = { state: "unknown" };
        else if (f.latest === f.pkg.installed) latest = checked.fact;
        else latest = (await asFact(p.latest)).fact;
      }
      const facts: PackageFacts = {
        privateOrLocal: f.pkg.privateOrLocal,
        registry: f.registry,
        installedKnown,
        deprecatedInstalled: f.deprecatedInstalled,
        deprecatedLatest: f.deprecatedLatest,
        advisoriesInstalled: checked.fact,
        advisoriesLatest: latest,
        daysSinceLatestRelease: f.daysSinceLatestRelease,
        maintainedScore: f.maintained,
        sourceRepoKnown: f.repo !== null,
        sourceRepoVerified: f.repoVerified,
        deep: { state: "not-checked" },
      };
      out.push({ fast: f, facts, advisoryIds: checked.ids.slice(0, 10) });
    }
    return out;
  }

  function toRow(p: Prepared, facts: PackageFacts): CheckupRow {
    const t = triage(facts);
    const { pkg } = p.fast;
    return {
      ecosystem: pkg.ecosystem,
      name: pkg.name,
      requested: pkg.requested.slice(0, 300),
      installed: pkg.installed,
      kind: pkg.kind,
      privateOrLocal: pkg.privateOrLocal,
      class: t.class,
      recommendation: t.recommendation,
      reasons: t.reasons,
      evidence: t.evidence,
      deepLabel: t.deepLabel,
      latestVersion: p.fast.latest,
      weeklyDownloads: p.fast.downloads,
      sourceRepo: p.fast.repo,
      sourceRepoVerified: p.fast.repoVerified,
      advisoryIds: p.advisoryIds,
    };
  }

  /** One deep check through the cached vital signs, and for a dead repository with forks, the community check. */
  async function deepCheck(repo: string, budget: { left: number; reached: boolean }): Promise<DeepFacts> {
    const url = `https://github.com/${repo}`;
    const v = await vitals.getVitals(url);
    if (!v.ok) return { state: "failed" };
    const s = v.value;
    let activeFork: boolean | null = s.status === "dead" && s.activeForkCount === 0 ? false : null;
    if (s.status === "dead" && s.activeForkCount > 0) {
      if (budget.left >= CHECKUP_LIMITS.forkCost) {
        budget.left -= CHECKUP_LIMITS.forkCost;
        const c = await community.getCommunity(url);
        if (c.ok && c.value.complete) activeFork = c.value.recommendation.kind === "adopt-fork" ? true : c.value.recommendation.kind === "unknown" ? null : false;
      } else budget.reached = true;
    }
    return {
      state: "done",
      status: s.status,
      archived: s.archived,
      singleContributor: s.distinctContributors12m === null ? null : s.distinctContributors12m === 1,
      activeFork,
    };
  }

  /** The manifest to scan, or the error code that ends the scan. */
  async function resolve(input: CheckupInput): Promise<{ ok: true; manifest: Resolved } | { ok: false; code: CheckupErrorCode }> {
    if (input.kind === "manifest") {
      const r = parseManifest(input.text, { ...(input.filename !== undefined && { filename: input.filename }), includeDev: input.includeDev });
      return r.ok ? { ok: true, manifest: r.value } : { ok: false, code: errorCodeOf(r.error) };
    }
    if (input.kind === "packages") {
      const seen = new Set<string>();
      const packages: ManifestPackage[] = [];
      for (const p of input.packages) {
        if (!validPackageName(p.name) || (p.version !== null && !validVersion(p.version))) continue;
        const key = `${p.ecosystem}\u0000${p.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        packages.push({ ecosystem: p.ecosystem, name: p.name, requested: p.version ?? "(from a share link)", installed: p.version, kind: "runtime", privateOrLocal: false });
      }
      if (packages.length === 0) return { ok: false, code: "NO_PACKAGES" };
      return { ok: true, manifest: { format: "share link", packages: packages.slice(0, MAX_PACKAGES), skipped: Math.max(0, packages.length - MAX_PACKAGES), devPackages: [], ignored: 0 } };
    }
    const ref = parseRepoUrl(input.url);
    if (!ref.ok) return { ok: false, code: "INVALID_URL" };
    const files = new Map<RootFileName, string>();
    let unavailable = 0;
    let tooLarge = 0;
    for (const name of ROOT_FILE_NAMES) {
      const r = await github.fetchRootFile(ref.value, name);
      if (r.status === "ok") files.set(name, r.text);
      else if (r.status === "unavailable") unavailable += 1;
      else if (r.status === "too-large") tooLarge += 1;
    }
    if (files.size === 0) return { ok: false, code: unavailable > 0 ? "GITHUB_UNAVAILABLE" : tooLarge > 0 ? "TOO_LARGE" : "NO_MANIFEST" };
    const groups: { name: string; text: string }[][] = [];
    const node = (["package.json", "package-lock.json"] as const).filter((n) => files.has(n)).map((n) => ({ name: n, text: files.get(n) as string }));
    if (node.length > 0) groups.push(node);
    for (const n of ["pyproject.toml", "requirements.txt"] as const) if (files.has(n)) groups.push([{ name: n, text: files.get(n) as string }]);
    const parts: ParsedManifest[] = [];
    let firstError: ManifestError | null = null;
    for (const g of groups) {
      const r = parseManifestFiles(g, { includeDev: input.includeDev });
      if (r.ok) parts.push(r.value);
      else firstError ??= r.error;
    }
    if (parts.length === 0) return { ok: false, code: errorCodeOf(firstError ?? { code: "NO_PACKAGES" }) };
    return { ok: true, manifest: mergeParsed(parts) };
  }

  return {
    async *scan(input, signal) {
      const started = now();
      const resolved = await resolve(input);
      if (!resolved.ok) {
        yield { type: "error", code: resolved.code };
        return;
      }
      const m = resolved.manifest;
      yield { type: "start", total: m.packages.length, skipped: m.skipped, devListed: m.devPackages.length, ignored: m.ignored, format: m.format };

      const prepared: Prepared[] = [];
      const rows = new Map<string, CheckupRow>();
      const severityBudget = { left: CHECKUP_LIMITS.osvDetails };
      let timedOut = 0;

      for (let from = 0; from < m.packages.length; from += CHECKUP_LIMITS.chunk) {
        if (signal.aborted) return;
        const chunk = m.packages.slice(from, from + CHECKUP_LIMITS.chunk);
        if (now() - started > deadlineMs) {
          timedOut += m.packages.length - from;
          break;
        }
        const fasts = await mapWithLimit(chunk, CHECKUP_LIMITS.concurrency, (pkg) => fastCheck(pkg));
        for (const p of await prepareChunk(fasts, severityBudget)) {
          const row = toRow(p, p.facts);
          prepared.push(p);
          rows.set(rowKey(row), row);
          yield { type: "package", row };
        }
      }

      // Deep phase: the riskiest packages with a source repository, within the GitHub budget.
      const budget = { left: CHECKUP_LIMITS.githubBudget, reached: false };
      const candidates = prepared
        .filter((p) => p.fast.repo !== null && !p.fast.pkg.privateOrLocal)
        .map((p, order) => ({ p, order, rank: riskRank(rows.get(rowKey(p.fast.pkg)) as CheckupRow) }))
        .sort((a, b) => b.rank - a.rank || a.order - b.order)
        .map((c) => c.p);
      const chosen: Prepared[] = [];
      for (const p of candidates) {
        if (chosen.length >= CHECKUP_LIMITS.maxDeep) break;
        if (budget.left < CHECKUP_LIMITS.deepCost) {
          budget.reached = true;
          break;
        }
        budget.left -= CHECKUP_LIMITS.deepCost;
        chosen.push(p);
      }
      const DEEP_AT_ONCE = 3;
      for (let from = 0; from < chosen.length; from += DEEP_AT_ONCE) {
        if (signal.aborted) return;
        if (now() - started > deadlineMs) break;
        const group = chosen.slice(from, from + DEEP_AT_ONCE);
        const results = await Promise.all(group.map((p) => deepCheck(p.fast.repo as string, budget)));
        for (let i = 0; i < group.length; i++) {
          const p = group[i] as Prepared;
          const row = toRow(p, { ...p.facts, deep: results[i] as DeepFacts });
          rows.set(rowKey(row), row);
          yield { type: "deep", ecosystem: row.ecosystem, name: row.name, row };
        }
      }

      const finalRows = [...rows.values()];
      yield {
        type: "done",
        counts: countClasses(finalRows),
        notDeepChecked: finalRows.filter((r) => r.deepLabel === "not deep-checked").length,
        deepChecked: finalRows.filter((r) => r.deepLabel === "deep-checked").length,
        budgetReached: budget.reached,
        timedOut,
      };
    },
  };
}
