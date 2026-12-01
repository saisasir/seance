import "server-only";
import { buildCommunityFixes, communityReportSchema, type CommunityReport } from "@/lib/communityFixes";
import { EngineError } from "@/lib/errors";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { GitHubClient } from "./github";
import type { VitalsService } from "./vitalsService";

// Community fixes waiting. See .kiro/specs/community-fixes.

export type CommunityService = { getCommunity(url: string): Promise<Result<CommunityReport, EngineError>> };

export type CommunityServiceDeps = {
  vitals: VitalsService;
  github: Pick<GitHubClient, "fetchCommunity">;
  cache: TtlCache<CommunityReport>;
  now?: () => Date;
  log?: (message: string) => void;
};

export function createCommunityService(deps: CommunityServiceDeps): CommunityService {
  const { vitals, github, cache, now = () => new Date(), log = console.error } = deps;

  return {
    async getCommunity(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);

      // Usually a cache hit: the certificate asked for the same vital signs a moment ago.
      const v = await vitals.getVitals(url);
      if (!v.ok) return v;

      // The canonical name, so a renamed repository is compared under the name GitHub uses now.
      const ref = { owner: v.value.owner, repo: v.value.repo };
      const raw = await github.fetchCommunity(ref, {
        defaultBranch: v.value.metadata.defaultBranch,
        forks: v.value.activeForks.map((f) => f.fullName),
      });

      const report = communityReportSchema.safeParse(buildCommunityFixes(v.value, raw, now()));
      if (!report.success) {
        log(`community: report failed validation: ${report.error.issues.map((i) => i.path.join(".")).join(", ")}`);
        return err(new EngineError("INTERNAL_ERROR"));
      }

      // Only a complete answer is cached. When GitHub left any part unanswered, the next request tries again.
      if (report.data.complete) cache.set(key, report.data);
      return ok(report.data);
    },
  };
}
