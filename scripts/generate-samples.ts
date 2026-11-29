/**
 * Builds the saved example reports in src/lib/sampleReports/ from real GitHub and AI data,
 * through the same engine the API uses. Run it by hand, then review and commit the JSON files:
 *
 *   npm run samples
 *
 * Needs the key for the provider in AI_PROVIDER (GOOGLE_API_KEY by default, or ANTHROPIC_API_KEY).
 * GITHUB_TOKEN is recommended (in the shell or .env.local).
 * It uses 1 or 2 AI calls and about 9 GitHub requests per example.
 */
import { writeFileSync } from "node:fs";
import { EXAMPLE_GRAVES } from "../src/lib/examples";
import { formatRepoUrl, repoKey } from "../src/lib/repoUrl";
import { sampleFileName, savedReportFileSchema, SAMPLE_KEYS } from "../src/lib/sampleReports";
import { createEngine } from "../src/server/engine";
import { serverEnvSchema } from "../src/server/env";
import { loadEnvLocal } from "./loadEnv";

async function main(): Promise<number> {
  loadEnvLocal();
  const env = serverEnvSchema.parse(process.env);
  const keyName = env.AI_PROVIDER === "anthropic" ? "ANTHROPIC_API_KEY" : "GOOGLE_API_KEY";
  const aiKey = env.AI_PROVIDER === "anthropic" ? env.ANTHROPIC_API_KEY : env.GOOGLE_API_KEY;
  if (!aiKey) {
    console.error(`${keyName} is not set. Add it to .env.local or the shell, then run again.`);
    return 1;
  }
  if (!env.GITHUB_TOKEN) console.warn("GITHUB_TOKEN is not set. GitHub may rate-limit these requests.");

  // No saved reports are passed in, so a failure is reported as a failure, never replaced by an old sample.
  const engine = createEngine({ env, fetch: (url, init) => fetch(url, init) });
  let failures = 0;

  for (const grave of EXAMPLE_GRAVES) {
    const key = repoKey(grave);
    if (!SAMPLE_KEYS.includes(key)) {
      console.error(`${key}: no sample file is registered in src/lib/sampleReports/index.ts. Add one first.`);
      failures += 1;
      continue;
    }
    const result = await engine.autopsy.getAutopsy(formatRepoUrl(grave.owner, grave.repo));
    if (!result.ok) {
      console.error(`${key}: failed with ${result.error.code}. The old file was left alone.`);
      failures += 1;
      continue;
    }
    // A report without the coroner's notes (signal-depth) is a failure here: a saved example must be complete.
    if (!result.value.aiAvailable) {
      console.error(`${key}: the AI step failed (${result.value.aiFailure?.reason ?? "unknown"}). The old file was left alone.`);
      failures += 1;
      continue;
    }
    const { savedExample: _none, aiFailure: _noFailure, ...report } = result.value;
    const file = savedReportFileSchema.parse({ savedAt: new Date().toISOString(), report });
    const path = new URL(`../src/lib/sampleReports/${sampleFileName(grave)}`, import.meta.url);
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
    console.log(`${key}: saved (status ${report.vitals.status}, score ${report.vitals.revival.score}).`);
  }
  return failures === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(`generate-samples failed: ${e instanceof Error ? e.name : typeof e}`);
    process.exit(1);
  },
);
