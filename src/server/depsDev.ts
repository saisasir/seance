import "server-only";
import type { z } from "zod";
import { validAdvisoryId, validPackageName, validVersion, type Fetched, type RegistrySystem } from "@/lib/ecosystem";
import {
  depsDevAdvisorySchema,
  depsDevPackageSchema,
  depsDevProjectSchema,
  depsDevProjectVersionsSchema,
  depsDevVersionSchema,
  type DepsDevAdvisory,
  type DepsDevPackage,
  type DepsDevProject,
  type DepsDevProjectVersions,
  type DepsDevVersion,
} from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import type { FetchFn } from "./github";
import { getJson, RegistryError } from "./registryHttp";

// deps.dev v3, which needs no key and allows caching. https://docs.deps.dev/api/v3/
// Answers and 404s are cached for six hours. Failures are never cached.

export const DEPS_DEV_BASE_URL = "https://api.deps.dev";
export const SIX_HOURS = 6 * 60 * 60 * 1000;

const enc = encodeURIComponent;
/** An owner or repository name as GitHub spells them. */
const REPO_PART = /^[\w.-]{1,100}$/;

export type DepsDevClient = {
  /** The Scorecard and host facts for a GitHub repository. */
  getProject(owner: string, repo: string): Promise<Fetched<DepsDevProject>>;
  /** The package versions deps.dev maps to a GitHub repository. */
  getProjectVersions(owner: string, repo: string): Promise<Fetched<DepsDevProjectVersions>>;
  getPackage(system: RegistrySystem, name: string): Promise<Fetched<DepsDevPackage>>;
  getVersion(system: RegistrySystem, name: string, version: string): Promise<Fetched<DepsDevVersion>>;
  getAdvisory(id: string): Promise<Fetched<DepsDevAdvisory>>;
};

export type DepsDevClientOptions = {
  fetch: FetchFn;
  baseUrl?: string;
  timeoutMs?: number;
  /** First wait before a retry of a failed request. Tests set 0. */
  retryDelayMs?: number;
  /** Injectable so a test can use its own clock and size. */
  cache?: TtlCache<Fetched<unknown>>;
};

export function createDepsDevClient(options: DepsDevClientOptions): DepsDevClient {
  const { fetch, baseUrl = DEPS_DEV_BASE_URL, timeoutMs = 10_000, retryDelayMs, cache = new TtlCache<Fetched<unknown>>(SIX_HOURS, 2000) } = options;

  async function get<S extends z.ZodType>(path: string, schema: S): Promise<Fetched<z.infer<S>>> {
    const hit = cache.get(path);
    if (hit) return hit as Fetched<z.infer<S>>;
    const result = await getJson({ fetch, source: "deps.dev", baseUrl, path, schema, timeoutMs, ...(retryDelayMs !== undefined && { retryDelayMs }) });
    cache.set(path, result); // Only answers and 404s get here: a failure throws.
    return result;
  }

  const invalid = () => new RegistryError("deps.dev", "INVALID_INPUT");

  function projectPath(owner: string, repo: string): string {
    if (!REPO_PART.test(owner) || !REPO_PART.test(repo)) throw invalid();
    return `/v3/projects/${enc(`github.com/${owner}/${repo}`)}`;
  }

  function packagePath(system: RegistrySystem, name: string): string {
    if (!validPackageName(name)) throw invalid();
    return `/v3/systems/${system}/packages/${enc(name)}`;
  }

  return {
    getProject: (owner, repo) => get(projectPath(owner, repo), depsDevProjectSchema),
    getProjectVersions: (owner, repo) => get(`${projectPath(owner, repo)}:packageversions`, depsDevProjectVersionsSchema),
    getPackage: (system, name) => get(packagePath(system, name), depsDevPackageSchema),
    getVersion(system, name, version) {
      if (!validVersion(version)) throw invalid();
      return get(`${packagePath(system, name)}/versions/${enc(version)}`, depsDevVersionSchema);
    },
    getAdvisory(id) {
      if (!validAdvisoryId(id)) throw invalid();
      return get(`/v3/advisories/${enc(id)}`, depsDevAdvisorySchema);
    },
  };
}
