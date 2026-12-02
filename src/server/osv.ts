import "server-only";
import { z } from "zod";
import { validAdvisoryId, validPackageName, validVersion } from "@/lib/ecosystem";
import type { Ecosystem } from "@/lib/manifest/types";
import type { Severity } from "@/lib/triage";
import { TtlCache } from "@/lib/ttlCache";
import type { FetchFn } from "./github";
import { getJson, RegistryError } from "./registryHttp";
import { postJson } from "./registryPost";

// OSV (osv.dev): known advisories for a package version. No key. https://google.github.io/osv.dev/api/
// "No advisories found" (an answer with no vulns) and "advisories unknown" (the request failed: null) are different results.

export const OSV_BASE_URL = "https://api.osv.dev";
export const OSV_BATCH_SIZE = 100;
const ONE_HOUR = 60 * 60 * 1000;
const SIX_HOURS = 6 * 60 * 60 * 1000;
const enc = encodeURIComponent;

const OSV_NAMES: Record<Ecosystem, string> = { NPM: "npm", PYPI: "PyPI" };

export type OsvQuery = { ecosystem: Ecosystem; name: string; version: string };
/** What OSV listed for one version: how many advisories, and the IDs that are safe to link. */
export type OsvFound = { count: number; ids: string[] };

const batchSchema = z.object({
  results: z.array(z.object({ vulns: z.array(z.object({ id: z.string().max(200) })).optional() })),
});
const vulnSchema = z.object({ database_specific: z.unknown().optional() });

export type OsvClient = {
  /**
   * One entry per query, in order. `null` means unknown: the request failed, or the query was not valid and was
   * never sent. A version with no advisories gives `{ count: 0, ids: [] }`. Batches of at most 100 go out one after another.
   */
  queryBatch(queries: readonly OsvQuery[]): Promise<(OsvFound | null)[]>;
  /** The severity OSV or GitHub's database gives an advisory, or null when it gives none. Throws RegistryError when OSV did not answer. */
  getSeverity(id: string): Promise<Severity | null>;
};

export type OsvClientOptions = {
  fetch: FetchFn;
  baseUrl?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  /** One safe line when a batch fails: the source, the code and the status. Never a body. */
  log?: (message: string) => void;
  now?: () => number;
};

const SEVERITY_WORDS: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MODERATE: "medium", MEDIUM: "medium", LOW: "low" };

function severityOf(databaseSpecific: unknown): Severity | null {
  if (typeof databaseSpecific !== "object" || databaseSpecific === null) return null;
  const word = (databaseSpecific as Record<string, unknown>).severity;
  return typeof word === "string" ? (SEVERITY_WORDS[word.toUpperCase()] ?? null) : null;
}

export function createOsvClient(options: OsvClientOptions): OsvClient {
  const { fetch, baseUrl = OSV_BASE_URL, timeoutMs = 10_000, retryDelayMs, log = console.warn, now = Date.now } = options;
  const found = new TtlCache<OsvFound>(ONE_HOUR, 4000, now);
  const severities = new TtlCache<{ severity: Severity | null }>(SIX_HOURS, 2000, now);
  const retry = retryDelayMs !== undefined ? { retryDelayMs } : {};

  const validQuery = (q: OsvQuery): boolean => validPackageName(q.name) && validVersion(q.version);
  const keyOf = (q: OsvQuery): string => `${q.ecosystem}\u0000${q.name}\u0000${q.version}`;

  return {
    async queryBatch(queries) {
      const out: (OsvFound | null)[] = queries.map(() => null);
      // Only valid, uncached queries are sent. The same query twice is sent once.
      const pending = new Map<string, { query: OsvQuery; at: number[] }>();
      queries.forEach((q, i) => {
        if (!validQuery(q)) return;
        const key = keyOf(q);
        const hit = found.get(key);
        if (hit) {
          out[i] = hit;
          return;
        }
        const have = pending.get(key);
        if (have) have.at.push(i);
        else pending.set(key, { query: q, at: [i] });
      });
      const items = [...pending.values()];
      for (let from = 0; from < items.length; from += OSV_BATCH_SIZE) {
        const batch = items.slice(from, from + OSV_BATCH_SIZE);
        try {
          const res = await postJson({
            fetch,
            source: "osv.dev",
            baseUrl,
            path: "/v1/querybatch",
            body: { queries: batch.map(({ query }) => ({ package: { name: query.name, ecosystem: OSV_NAMES[query.ecosystem] }, version: query.version })) },
            schema: batchSchema,
            timeoutMs,
            ...retry,
          });
          // An answer that does not line up with the questions cannot be trusted: the whole batch stays unknown.
          if (res.status !== "ok" || res.value.results.length !== batch.length) {
            log(`osv: batch unavailable code=UPSTREAM_ERROR status=${res.status === "ok" ? "mismatch" : "not-found"}`);
            continue;
          }
          batch.forEach((item, k) => {
            const vulns = res.value.results[k]?.vulns ?? [];
            const result: OsvFound = { count: vulns.length, ids: vulns.map((v) => v.id).filter(validAdvisoryId).slice(0, 10) };
            found.set(keyOf(item.query), result);
            for (const i of item.at) out[i] = result;
          });
        } catch (e) {
          if (!(e instanceof RegistryError)) throw e;
          log(`osv: batch unavailable code=${e.code} status=${e.status ?? "none"}`);
        }
      }
      return out;
    },

    async getSeverity(id) {
      if (!validAdvisoryId(id)) throw new RegistryError("osv.dev", "INVALID_INPUT");
      const hit = severities.get(id);
      if (hit) return hit.severity;
      const res = await getJson({ fetch, source: "osv.dev", baseUrl, path: `/v1/vulns/${enc(id)}`, schema: vulnSchema, timeoutMs, ...retry });
      const severity = res.status === "ok" ? severityOf(res.value.database_specific) : null;
      severities.set(id, { severity });
      return severity;
    },
  };
}
