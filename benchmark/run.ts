/**
 * Fetches each repository in benchmark/repos.json, computes VitalSigns (status and score, no AI), and prints
 * expected vs. actual status, the evidence strength, and the activity source. Makes about 9 GitHub requests per
 * repository (6 before signal-depth added the release, merged pull request, and CI requests).
 *
 *   npm run benchmark                 all repositories
 *   npm run benchmark -- atom/atom    only the named ones
 *
 * Set GITHUB_TOKEN (in the shell or .env.local). Without it GitHub allows 60 requests an hour.
 */
import { readFileSync } from "node:fs";
import { benchmarkFileSchema, formatBenchmarkTable, type BenchmarkRow } from "../src/lib/benchmark";
import { formatRepoUrl } from "../src/lib/repoUrl";
import { createEngine } from "../src/server/engine";
import { serverEnvSchema } from "../src/server/env";
import { loadEnvLocal } from "../scripts/loadEnv";

async function main(): Promise<number> {
  loadEnvLocal();
  const env = serverEnvSchema.parse(process.env);
  if (!env.GITHUB_TOKEN) console.warn("GITHUB_TOKEN is not set. GitHub allows only 60 requests an hour, about 6 repositories.");

  const file = benchmarkFileSchema.parse(JSON.parse(readFileSync(new URL("./repos.json", import.meta.url), "utf8")));
  const wanted = new Set(process.argv.slice(2).map((r) => r.toLowerCase()));
  const entries = wanted.size === 0 ? file.repos : file.repos.filter((e) => wanted.has(e.repo.toLowerCase()));

  const engine = createEngine({ env, fetch: (url, init) => fetch(url, init) });
  const rows: BenchmarkRow[] = [];
  for (const entry of entries) {
    const [owner = "", repo = ""] = entry.repo.split("/");
    const result = await engine.vitals.getVitals(formatRepoUrl(owner, repo));
    rows.push(
      result.ok
        ? {
            repo: entry.repo,
            expected: entry.expected,
            actual: result.value.status,
            evidence: result.value.evidenceStrength,
            source: result.value.activitySource,
            score: result.value.revival.score,
            label: result.value.revival.label,
            reason: result.value.statusReasons[0] ?? "",
          }
        : { repo: entry.repo, expected: entry.expected, error: result.error.code },
    );
    console.error(`checked ${entry.repo}`);
  }

  console.log(formatBenchmarkTable(rows));
  return rows.some((r) => "error" in r) ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(`benchmark failed: ${e instanceof Error ? e.name : typeof e}`);
    process.exit(1);
  },
);
