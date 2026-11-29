import "server-only";
import { EngineError } from "@/lib/errors";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import { vitalSignsSchema, type VitalSigns } from "@/lib/schemas";
import type { TtlCache } from "@/lib/ttlCache";
import { computeVitalSigns } from "@/lib/vitals";
import { GitHubError, type GitHubClient } from "./github";

export type VitalsService = { getVitals(url: string): Promise<Result<VitalSigns, EngineError>> };

export type VitalsServiceDeps = {
  github: Pick<GitHubClient, "fetchSnapshot">;
  cache: TtlCache<VitalSigns>;
  now?: () => Date;
  log?: (message: string) => void;
};

export function createVitalsService(deps: VitalsServiceDeps): VitalsService {
  const { github, cache, now = () => new Date(), log = console.error } = deps;

  return {
    async getVitals(url) {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));
      const ref = parsed.value;

      const key = repoKey(ref);
      const hit = cache.get(key);
      if (hit) return ok(hit);

      let snapshot;
      try {
        snapshot = await github.fetchSnapshot(ref);
      } catch (e) {
        if (!(e instanceof GitHubError)) throw e;
        if (e.code !== "REPO_NOT_FOUND") log(`vitals: GitHub ${e.code} status=${e.status ?? "none"}`);
        return err(new EngineError(e.code));
      }

      const checked = vitalSignsSchema.safeParse(computeVitalSigns(ref, snapshot, now()));
      if (!checked.success) {
        log(`vitals: computed VitalSigns failed validation: ${checked.error.issues.map((i) => i.path.join(".")).join(", ")}`);
        return err(new EngineError("INTERNAL_ERROR"));
      }

      cache.set(key, checked.data);
      return ok(checked.data);
    },
  };
}
