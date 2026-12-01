import "server-only";
import {
  buildEcosystemRecord,
  ecosystemReportSchema,
  isRegistrySystem,
  MAX_ADVISORIES_PER_PACKAGE,
  MAX_ADVISORIES_TOTAL,
  MAX_PACKAGES,
  validAdvisoryId,
  validPackageName,
  validVersion,
  type EcosystemRaw,
  type EcosystemReport,
  type Fetched,
  type PackageRef,
  type RawPackage,
} from "@/lib/ecosystem";
import { mapWithLimit } from "@/lib/concurrency";
import { EngineError } from "@/lib/errors";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { DepsDevClient } from "./depsDev";
import type { NpmDownloadsClient } from "./npmDownloads";
import { RegistryError } from "./registryHttp";
import type { VitalsService } from "./vitalsService";
// The ecosystem record of a repository's published packages. See .kiro/specs/ecosystem-record.
export type EcosystemService = { getEcosystem(url: string): Promise<Result<EcosystemReport, EngineError>> };
export type EcosystemServiceDeps = {
  vitals: VitalsService;
  depsDev: DepsDevClient;
  npm: NpmDownloadsClient;
  cache: TtlCache<EcosystemReport>;
  now?: () => Date;
  log?: (message: string) => void;
};
/** Per package, at most two requests run at once, and three packages run side by side: six in flight at most. */
const PACKAGE_CONCURRENCY = MAX_PACKAGES;
const ADVISORY_CONCURRENCY = 6;
type EcosystemResult = Result<EcosystemReport, EngineError>;
export function createEcosystemService(deps: EcosystemServiceDeps): EcosystemService {
  const { vitals, depsDev, npm, cache, now = () => new Date(), log = console.error } = deps;
  /** One request per repository at a time. A second caller for the same repository waits for the first one's answer. */
  const pending = new Map<string, Promise<EcosystemResult>>();
  /**
   * Turns a registry failure into "unavailable", so one failed request never hides the answers of the others.
   * Anything that is not a RegistryError is a bug in this code: it is rethrown, not hidden.
   */
  async function settle<T>(run: () => Promise<Fetched<T>>): Promise<Fetched<T>> {
    try {
      return await run();
    } catch (e) {
      if (!(e instanceof RegistryError)) throw e;
      // Source, code and status only: nothing from the request or the response.
      log(`ecosystem: ${e.source} ${e.code}${e.status === null ? "" : ` ${e.status}`}`);
      return { status: "unavailable" };
    }
  }
  /** The distinct packages deps.dev maps to the repository, in the order it lists them. */
  function distinctPackages(versions: { versionKey: { system: string; name: string } }[]): PackageRef[] {
    const seen = new Set<string>();
    const refs: PackageRef[] = [];
    for (const { versionKey } of versions) {
      const { system, name } = versionKey;
      if (!isRegistrySystem(system) || !validPackageName(name)) continue;
      const id = `${system}\u0000${name}`;
      if (seen.has(id)) continue;
      seen.add(id);
      refs.push({ system, name });
    }
    return refs;
  }
  type Stage = Omit<RawPackage, "advisories"> & { advisoryIds: string[] };
  async function lookUp(ref: PackageRef): Promise<Stage> {
    const pkg = await settle(() => depsDev.getPackage(ref.system, ref.name));
    const latest = pkg.status === "ok" ? ((pkg.value.versions ?? []).find((v) => v.isDefault === true)?.versionKey.version ?? null) : null;
    const latestVersion = latest !== null && validVersion(latest) ? latest : null;
    const [version, downloads] = await Promise.all([
      // A failed package request leaves the version unknown. A package with no valid latest version has none to look up.
      pkg.status === "ok" && latestVersion === null
        ? Promise.resolve<Fetched<never>>({ status: "not-found" })
        : pkg.status === "ok" && latestVersion !== null
          ? settle(() => depsDev.getVersion(ref.system, ref.name, latestVersion))
          : Promise.resolve<Fetched<never>>(pkg.status === "not-found" ? { status: "not-found" } : { status: "unavailable" }),
      ref.system === "NPM" ? settle(() => npm.getWeekly(ref.name)) : Promise.resolve(null),
    ]);
    const ids = version.status === "ok" ? (version.value.advisoryKeys ?? []).map((k) => k.id).filter(validAdvisoryId) : [];
    return { ref, package: pkg, latestVersion, version, downloads, advisoryIds: [...new Set(ids)] };
  }
  async function build(url: string, key: string): Promise<EcosystemResult> {
    const v = await vitals.getVitals(url);
    if (!v.ok) return v;
    // The canonical name, so a renamed repository is looked up under the name GitHub uses now.
    const repo = { owner: v.value.owner, repo: v.value.repo };
    const [project, versions] = await Promise.all([
      settle(() => depsDev.getProject(repo.owner, repo.repo)),
      settle(() => depsDev.getProjectVersions(repo.owner, repo.repo)),
    ]);
    const refs = versions.status === "ok" ? distinctPackages(versions.value.versions ?? []) : [];
    const mapped: Fetched<{ total: number }> =
      versions.status === "ok" ? { status: "ok", value: { total: refs.length } } : versions.status === "not-found" ? { status: "not-found" } : { status: "unavailable" };
    const stages = await mapWithLimit(refs.slice(0, MAX_PACKAGES), PACKAGE_CONCURRENCY, lookUp);
    // The advisory budget is spent in package order, so no request is made for an advisory that will not be shown.
    let budget = MAX_ADVISORIES_TOTAL;
    const wanted: { stage: number; id: string }[] = [];
    stages.forEach((s, stage) => {
      const ids = s.advisoryIds.slice(0, Math.min(MAX_ADVISORIES_PER_PACKAGE, budget));
      budget -= ids.length;
      for (const id of ids) wanted.push({ stage, id });
    });
    const details = await mapWithLimit(wanted, ADVISORY_CONCURRENCY, async (w) => settle(() => depsDev.getAdvisory(w.id)));
    const packages: RawPackage[] = stages.map(({ advisoryIds: _ids, ...rest }, stage) => ({
      ...rest,
      advisories: wanted.flatMap((w, i) => (w.stage === stage ? [{ id: w.id, detail: details[i] as Fetched<never> }] : [])),
    }));
    const raw: EcosystemRaw = { project, mapped, packages };
    const record = ecosystemReportSchema.safeParse(buildEcosystemRecord(repo, raw, now()));
    if (!record.success) {
      log(`ecosystem: record failed validation: ${record.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      return err(new EngineError("INTERNAL_ERROR"));
    }
    // Only a complete answer is cached. When a registry left any request unanswered, the next request tries again.
    if (record.data.complete) cache.set(key, record.data);
    return ok(record.data);
  }
  return {
    async getEcosystem(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));
      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);
      const running = pending.get(key);
      if (running) return running;
      const started = build(url, key);
      pending.set(key, started);
      try {
        return await started;
      } finally {
        pending.delete(key);
      }
    },
  };
}
