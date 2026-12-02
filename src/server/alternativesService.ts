import "server-only";
import {
  buildAlternativesCompare,
  MAX_COMPARED,
  originalFactsOf,
  slugFromUrl,
  type AlternativesReport,
  type AltRaw,
} from "@/lib/alternativesCompare";
import { EngineError } from "@/lib/errors";
import type { Report } from "@/lib/report";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { GitHubClient } from "./github";

// Living alternatives comparison. Reads the cached report, never starts an autopsy or an AI call.
// See .kiro/specs/alternatives-comparison.

export type AlternativesService = { getAlternatives(url: string): Promise<Result<AlternativesReport, EngineError>> };

export type AlternativesServiceDeps = {
  /** The autopsy report cache, read only. A missing report gives `{ state: "not-ready" }`. */
  reports: Pick<TtlCache<Report>, "get">;
  /**
   * The saved example reports. When an example grave is served from its saved copy (the live autopsy failed), that copy is
   * not cached, so the comparison reads it here. It needs no AI, only GitHub, so it works even when the AI is out.
   */
  saved?: { get(key: string): Report | null };
  github: Pick<GitHubClient, "fetchAlternative">;
  cache: TtlCache<AlternativesReport>;
  now?: () => Date;
  log?: (message: string) => void;
};

export function createAlternativesService(deps: AlternativesServiceDeps): AlternativesService {
  const { reports, saved, github, cache, now = () => new Date(), log = console.error } = deps;

  return {
    async getAlternatives(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = repoKey(parsed.value);
      // The cached report first (the live one). Failing that, the saved copy of an example grave.
      const report = reports.get(key) ?? saved?.get(key) ?? undefined;
      if (report === undefined) return ok({ state: "not-ready" });

      // Verified alternatives with a GitHub address. The slug comes from that address, never from the AI's name.
      const verified = (report.autopsy?.modernAlternatives ?? []).flatMap((a) => {
        const slug = a.verified ? slugFromUrl(a.url) : null;
        return slug === null ? [] : [{ slug, name: a.name }];
      });
      const picked = verified.slice(0, MAX_COMPARED);
      const omitted = verified.length - picked.length;

      const cacheKey = `${key}|${picked.map((p) => p.slug).join(",")}`;
      const hit = cache.get(cacheKey);
      if (hit) return ok(hit);

      const raws = await Promise.all(
        picked.map(async (p): Promise<AltRaw> => {
          const [owner = "", repo = ""] = p.slug.split("/");
          return { ...p, ...(await github.fetchAlternative({ owner, repo })) };
        }),
      );

      const built = buildAlternativesCompare({ original: originalFactsOf(report.vitals), alternatives: raws, omitted }, now());
      // Only a complete answer is cached. When GitHub left any part unanswered, the next request tries again.
      if (built.complete) cache.set(cacheKey, built);
      else log(`alternatives: incomplete answer rows=${built.rows.length}`);
      return ok(built);
    },
  };
}
