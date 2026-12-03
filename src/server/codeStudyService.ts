import "server-only";
import {
  codeStudyReportSchema,
  finishStudy,
  planStudy,
  type CodeStudyReport,
  type MemberManifest,
  type ReadOutcome,
  type RootManifest,
  type TreeInput,
} from "@/lib/codeStudy";
import { CODE_STUDY_CONCURRENCY, CODE_STUDY_FILE_BYTES, MODE_LIMITS, discoverWorkspaces, treeFiles, type StudyMode } from "@/lib/codeStudyPaths";
import { mapWithLimit } from "@/lib/concurrency";
import { EngineError } from "@/lib/errors";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { err, ok, type Result } from "@/lib/result";
import type { TtlCache } from "@/lib/ttlCache";
import type { GitHubClient } from "./github";
import type { VitalsService } from "./vitalsService";

// Code study (.kiro/specs/code-study). Three bounded modes (Standard 12 files, Deep 30, Extensive 50), all from the
// default branch. Nothing is executed or installed. GitHub calls per uncached study: 1 file list, plus at most
// `maxFiles` file reads. The root package.json, the pnpm workspace file and the workspace manifests are reads that
// count toward that limit, so the total never passes 1 + maxFiles.

export type CodeStudyService = { getCodeStudy(url: string, mode?: StudyMode): Promise<Result<CodeStudyReport, EngineError>> };

export type CodeStudyServiceDeps = {
  vitals: VitalsService;
  github: Pick<GitHubClient, "fetchTree" | "fetchRepoFile">;
  /** Only complete studies are kept. A partial one is answered and then asked for again. */
  cache: TtlCache<CodeStudyReport>;
  /** File text that was read, so asking for a deeper study does not read the same files again. Bounded, in memory. */
  fileCache?: TtlCache<ReadOutcome>;
  now?: () => Date;
  /** Milliseconds, for the time limit. Tests replace it. */
  clock?: () => number;
  log?: (message: string) => void;
};

export function createCodeStudyService(deps: CodeStudyServiceDeps): CodeStudyService {
  const { vitals, github, cache, fileCache, now = () => new Date(), clock = () => Date.now(), log = console.error } = deps;

  async function study(owner: string, repo: string, branch: string, mode: StudyMode): Promise<CodeStudyReport> {
    const limits = MODE_LIMITS[mode];
    const ref = { owner, repo };
    const deadline = clock() + limits.timeMs;
    const outcomes = new Map<string, ReadOutcome>();
    let bytes = 0;
    /** Bytes promised to reads that are still in flight. A read starts only if it could not pass the budget. */
    let reserved = 0;

    const cacheKey = (path: string) => `${owner}/${repo}@${branch}:${path}`;

    /** One file, within the time limit and the byte budget. A file that is not started says why. */
    async function budgeted(path: string): Promise<ReadOutcome> {
      if (clock() > deadline) return { status: "skipped", reason: "time-limit" };
      if (bytes + reserved + CODE_STUDY_FILE_BYTES > limits.byteBudget) return { status: "skipped", reason: "byte-budget" };
      reserved += CODE_STUDY_FILE_BYTES;
      try {
        const hit = fileCache?.get(cacheKey(path));
        const outcome = hit ?? (await github.fetchRepoFile(ref, branch, path));
        if (!hit && outcome.status === "ok") fileCache?.set(cacheKey(path), outcome);
        if (outcome.status === "ok") bytes += outcome.bytes;
        return outcome;
      } finally {
        reserved -= CODE_STUDY_FILE_BYTES;
      }
    }

    const tree = await github.fetchTree(ref, branch);
    const treeInput: TreeInput =
      tree.status === "ok" ? { status: "ok", entries: tree.entries, truncated: tree.truncated } : tree.status === "too-large" ? { status: "too-large" } : { status: "unavailable" };
    const files = tree.status === "ok" ? treeFiles(tree.entries).files : [];
    const has = (name: string) => files.some((f) => f.path === name);
    let earlyUnanswered = false;

    // The root package.json first: the entry points and workspaces it declares decide what else is read.
    let rootManifest: RootManifest = { status: "absent" };
    if (has("package.json")) {
      const pkg = await budgeted("package.json");
      outcomes.set("package.json", pkg);
      if (pkg.status === "ok") rootManifest = pkg.truncated ? { status: "too-large" } : { status: "ok", text: pkg.text };
      else if (pkg.status === "not-found") rootManifest = { status: "absent" };
      else {
        rootManifest = { status: "unavailable" };
        earlyUnanswered = true;
      }
    }

    let pnpmText: string | null = null;
    if (has("pnpm-workspace.yaml")) {
      const o = await budgeted("pnpm-workspace.yaml");
      outcomes.set("pnpm-workspace.yaml", o);
      if (o.status === "ok" && !o.truncated) pnpmText = o.text;
      else if (o.status === "unavailable" || o.status === "skipped") earlyUnanswered = true;
    }

    const workspaces = discoverWorkspaces({
      files,
      rootText: rootManifest.status === "ok" ? rootManifest.text : null,
      pnpmText,
      limit: limits.memberManifests,
    });
    const members: MemberManifest[] = await mapWithLimit(workspaces.dirs, CODE_STUDY_CONCURRENCY, async (dir) => {
      const path = `${dir}/package.json`;
      const o = await budgeted(path);
      outcomes.set(path, o);
      if (o.status === "unavailable" || o.status === "skipped") earlyUnanswered = true;
      return { dir, text: o.status === "ok" && !o.truncated ? o.text : null };
    });

    const plan = planStudy({ tree: treeInput, rootManifest, mode, members, workspaceTotal: workspaces.total, workspaceError: workspaces.error, workspaceUnchecked: workspaces.unchecked });
    const toRead = plan.choices.map((c) => c.path).filter((path) => !outcomes.has(path));
    const reads = await mapWithLimit(toRead, CODE_STUDY_CONCURRENCY, async (path) => ({ path, outcome: await budgeted(path) }));
    for (const { path, outcome } of reads) outcomes.set(path, outcome);

    return finishStudy({
      plan,
      outcomes,
      target: { owner, repo, branch },
      generatedAt: now().toISOString(),
      rootManifestUnavailable: earlyUnanswered,
    });
  }

  return {
    async getCodeStudy(url, mode = "standard") {
      const parsed = parseRepoUrl(url);
      if (!parsed.ok) return err(new EngineError("INVALID_URL", parsed.error));

      const key = `${repoKey(parsed.value)}#${mode}`;
      const hit = cache.get(key);
      if (hit) return ok(hit);

      // Usually a cache hit: the certificate asked for the same vital signs a moment ago.
      const v = await vitals.getVitals(url);
      if (!v.ok) return v;

      // The canonical name and the default branch, as GitHub reports them now.
      const report = await study(v.value.owner, v.value.repo, v.value.metadata.defaultBranch, mode);

      const checked = codeStudyReportSchema.safeParse(report);
      if (!checked.success) {
        log(`code: report failed validation: ${checked.error.issues.map((i) => i.path.join(".")).join(", ")}`);
        return err(new EngineError("INTERNAL_ERROR"));
      }
      if (checked.data.complete) cache.set(key, checked.data);
      return ok(checked.data);
    },
  };
}
