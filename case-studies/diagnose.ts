/**
 * Runs one repository through the same engine the app uses and saves the full report as JSON.
 * Used for the Resurrection case study (see case-studies/README.md).
 *
 *   npx tsx --conditions=react-server case-studies/diagnose.ts tj co case-studies/co/report.json
 *
 * Needs the key for the provider in AI_PROVIDER (GOOGLE_API_KEY by default). GITHUB_TOKEN is recommended.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { formatRepoUrl } from "../src/lib/repoUrl";
import { createEngine } from "../src/server/engine";
import { serverEnvSchema } from "../src/server/env";
import { loadEnvLocal } from "../scripts/loadEnv";

async function main(): Promise<number> {
  const [owner, repo, outPath] = process.argv.slice(2);
  if (!owner || !repo || !outPath) {
    console.error("Usage: diagnose.ts <owner> <repo> <output.json>. Pass all three, then run again.");
    return 1;
  }
  loadEnvLocal();
  const env = serverEnvSchema.parse(process.env);
  const engine = createEngine({ env, fetch: (url, init) => fetch(url, init) });
  const result = await engine.autopsy.getAutopsy(formatRepoUrl(owner, repo));
  if (!result.ok) {
    console.error(`${owner}/${repo}: failed with ${result.error.code}. Check the keys in .env.local and try again.`);
    return 1;
  }
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(result.value, null, 2)}\n`);
  const { vitals } = result.value;
  console.log(
    `${owner}/${repo}: status ${vitals.status}, evidence ${vitals.evidenceStrength}, score ${vitals.revival.score}, AI ${result.value.aiAvailable ? "ok" : `failed (${result.value.aiFailure?.reason ?? "unknown"})`}.`,
  );
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(`diagnose failed: ${e instanceof Error ? e.name : typeof e}`);
    process.exit(1);
  },
);
