import "server-only";
import { parseManifestFiles, type ManifestFile } from "@/lib/manifest";
import { ownDependenciesReportSchema, buildOwnDependencies, advisoryKeyOf, keyOf, packagesToLookUp, type LatestAnswer, type OwnDependenciesReport, type DepState } from "@/lib/ownDependencies";
import { EngineError } from "@/lib/errors";
import { mapWithLimit } from "@/lib/concurrency";
import { parseRepoUrl, repoKey, type RepoRef } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { DepsDevClient } from "./depsDev";
import type { GitHubClient, RootFileName } from "./github";
import { ROOT_FILE_NAMES } from "./github";
import type { OsvClient } from "./osv";
import { RegistryError } from "./registryHttp";
import type { ManifestPackage } from "@/lib/manifest/types";
// The repository's own dependency list (.kiro/specs/own-dependencies). Reads only the four root files, the registry and OSV.
export type OwnDependenciesService = { getDependencies(url: string): Promise<Result<OwnDependenciesReport, EngineError>> };
export type OwnDependenciesServiceDeps = {
  github: Pick<GitHubClient, "fetchRootFile">;
  depsDev: Pick<DepsDevClient, "getPackage">;
  osv: Pick<OsvClient, "queryBatch">;
  cache: TtlCache<OwnDependenciesReport>;
  now?: () => Date;
  log?: (message: string) => void;
};
/** Registry requests in flight at once. Each package costs one. */
const LOOKUP_CONCURRENCY = 6;

export function createOwnDependenciesService(deps: OwnDependenciesServiceDeps): OwnDependenciesService {
  const { github, depsDev, osv, cache, now = () => new Date(), log = console.error } = deps;

  /** A failed registry request becomes "unavailable". Anything else is a bug in this code and is rethrown. */
  async function settle<T>(run: () => Promise<{ status: "ok"; value: T } | { status: "not-found" } | { status: "unavailable" }>): Promise<{ status: "ok"; value: T } | { status: "not-found" } | { status: "unavailable" }> {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof RegistryError)) throw e;
      log(`own dependencies: ${e.source} ${e.code}${e.status === null ? "" : ` ${e.status}`}`);
      return { status: "unavailable" };
    }
  }

  async function build(ref: RepoRef, key: string): Promise<Result<OwnDependenciesReport, EngineError>> {
    // The four root files, by fixed name. A missing one is a fact; a failed one makes the answer incomplete.
    const roots = await Promise.all(ROOT_FILE_NAMES.map((name: RootFileName) => github.fetchRootFile(ref, name).then((r) => ({ name, r }))));
    const files: ManifestFile[] = [];
    let unavailable = false;
    for (const { name, r } of roots) {
      if (r.status === "ok") files.push({ name, text: r.text });
      else if (r.status === "unavailable" || r.status === "too-large") {
        unavailable = r.status === "unavailable" ? true : unavailable;
        log(`own dependencies: root file ${name} ${r.status}`);
      }
    }
    const fail = (state: DepState, complete: boolean, format: string | null, packages: ManifestPackage[] = [], devCount = 0) => {
      const report = buildOwnDependencies({ owner: ref.owner, repo: ref.repo, now: now(), state, format, packages, devCount, latest: new Map(), advisories: new Map(), complete });
      return finish(report, key, complete);
    };
    if (files.length === 0) return unavailable ? fail("unavailable", false, null) : fail("no-manifest", true, null);

    const parsed = parseManifestFiles(files, { includeDev: false });
    if (!parsed.ok) return fail("unreadable", !unavailable, null);
    const format = parsed.value.format;
    const devCount = parsed.value.devPackages.length;
    const packages = parsed.value.packages.filter((p) => p.kind === "runtime");
    const lookups = packagesToLookUp(packages);

    // Latest published version, one registry request per public package (default version, as deps.dev marks it).
    const latestEntries = await mapWithLimit(lookups, LOOKUP_CONCURRENCY, async (p) => {
      const pkg = await settle(() => depsDev.getPackage(p.ecosystem, p.name));
      const answer: LatestAnswer =
        pkg.status === "ok"
          ? { status: "ok", version: (pkg.value.versions ?? []).find((v) => v.isDefault === true)?.versionKey.version ?? null }
          : pkg.status === "not-found"
            ? { status: "not-found" }
            : { status: "unavailable" };
      return [keyOf(p.ecosystem, p.name), answer] as const;
    });
    const latest = new Map<string, LatestAnswer>(latestEntries);

    // Advisories for the exact installed versions, in one OSV batch. A failed batch leaves every count unknown.
    const exact = lookups.filter((p): p is ManifestPackage & { installed: string } => p.installed !== null);
    const advisories = new Map<string, number | null>();
    let osvFailed = false;
    if (exact.length > 0) {
      const answers = await osv.queryBatch(exact.map((p) => ({ ecosystem: p.ecosystem, name: p.name, version: p.installed })));
      exact.forEach((p, i) => {
        const found = answers[i] ?? null;
        if (found === null) osvFailed = true;
        advisories.set(advisoryKeyOf(p.ecosystem, p.name, p.installed), found === null ? null : found.count);
      });
    }

    const latestMissing = [...latest.values()].some((a) => a.status === "unavailable");
    const complete = !unavailable && !latestMissing && !osvFailed;
    const report = buildOwnDependencies({ owner: ref.owner, repo: ref.repo, now: now(), state: "ready", format, packages, devCount, latest, advisories, complete });
    return finish(report, key, complete);
  }

  function finish(report: OwnDependenciesReport, key: string, complete: boolean): Result<OwnDependenciesReport, EngineError> {
    const checked = ownDependenciesReportSchema.safeParse(report);
    if (!checked.success) {
      log(`own dependencies: report failed validation: ${checked.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return err(new EngineError("INTERNAL_ERROR"));
    }
    // Only a complete answer is cached. A failed request is asked again next time.
    if (complete) cache.set(key, checked.data);
    return ok(checked.data);
  }

  return {
    async getDependencies(url) {
      const parsedUrl = parseRepoUrl(url);
      if (!parsedUrl.ok) return err(new EngineError("INVALID_URL", parsedUrl.error));
      const key = repoKey(parsedUrl.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);
      return build(parsedUrl.value, key);
    },
  };
}