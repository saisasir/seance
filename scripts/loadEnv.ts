import { existsSync, readFileSync } from "node:fs";

/**
 * Loads KEY=VALUE lines from .env.local when it exists, without overriding variables already set.
 * Next.js does this for the app. The scripts run outside Next.js, so they do it here. Values are never printed.
 */
export function loadEnvLocal(path = ".env.local"): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^(["'])(.*)\1$/, "$2");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
