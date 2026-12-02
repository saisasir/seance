import "server-only";
import { EngineError } from "@/lib/errors";
import { buildReleaseReport, releaseReportSchema, type ReleaseReport } from "@/lib/releaseHistory";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { GitHubClient } from "./github";
import type { VitalsService } from "./vitalsService";
// The release history for the project timeline. See .kiro/specs/timeline-history.
export type TimelineService = { getTimeline(url: string): Promise<Result<ReleaseReport, EngineError>> };
export type TimelineServiceDeps = {
  vitals: VitalsService;
  github: Pick<GitHubClient, "fetchReleases">;
  cache: TtlCache<ReleaseReport>;
  now?: () => Date;
  log?: (message: string) => void;
};
export function createTimelineService(deps: TimelineServiceDeps): TimelineService {
  const { vitals, github, cache, now = () => new Date(), log = console.error } = deps;
  return {
    async getTimeline(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));
      const key = repoKey(parsed.value);
      const hit = cache.get(key);
      if (hit) return ok(hit);
      // Usually a cache hit: the certificate asked for the same vital signs a moment ago. It also gives the
      // canonical name, so a renamed repository is read under the name GitHub uses now.
      const v = await vitals.getVitals(url);
      if (!v.ok) return v;
      const raw = await github.fetchReleases({ owner: v.value.owner, repo: v.value.repo });
      const report = releaseReportSchema.safeParse(buildReleaseReport({ owner: v.value.owner, repo: v.value.repo }, raw, now()));
      if (!report.success) {
        log(`timeline: report failed validation: ${report.error.issues.map((i) => i.path.join(".")).join(", ")}`);
        return err(new EngineError("INTERNAL_ERROR"));
      }
      // Only an answer from GitHub is cached. When GitHub did not answer, the next request tries again.
      if (report.data.available) cache.set(key, report.data);
      return ok(report.data);
    },
  };
}
