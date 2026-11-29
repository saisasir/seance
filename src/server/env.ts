import "server-only";
import { z } from "zod";

export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";
export const DEFAULT_DAILY_AI_LIMIT = 200;

// Empty strings (as in .env.example) count as unset.
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

/** A whole number of AI calls per UTC day. 0 turns the AI off. Anything else fails at startup. */
const dailyLimit = optionalString.pipe(
  z
    .string()
    .regex(/^\d{1,9}$/, "DAILY_AI_LIMIT must be a whole number, such as 200")
    .transform(Number)
    .optional()
    .transform((v) => v ?? DEFAULT_DAILY_AI_LIMIT),
);

export const serverEnvSchema = z.object({
  GITHUB_TOKEN: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: optionalString.transform((v) => v ?? DEFAULT_ANTHROPIC_MODEL),
  DAILY_AI_LIMIT: dailyLimit,
  NODE_ENV: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** Never log or return the values from this function. */
export function getServerEnv(): ServerEnv {
  cached ??= serverEnvSchema.parse(process.env);
  return cached;
}

let warnedMissingToken = false;

/**
 * Production should always have GITHUB_TOKEN: without it, GitHub allows 60 requests an hour per IP,
 * and one report uses about six. Logs at most once per server instance. Never logs the value.
 */
export function warnIfGitHubTokenMissing(env: Pick<ServerEnv, "GITHUB_TOKEN" | "NODE_ENV">, log: (m: string) => void = console.warn): void {
  if (warnedMissingToken || env.NODE_ENV !== "production" || env.GITHUB_TOKEN) return;
  warnedMissingToken = true;
  log("seance: GITHUB_TOKEN is not set in production. GitHub will rate-limit requests at 60 per hour.");
}

/** For tests only. */
export function resetTokenWarningForTests(): void {
  warnedMissingToken = false;
}
