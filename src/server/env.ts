import "server-only";
import { z } from "zod";

export const DEFAULT_ANTHROPIC_MODEL = "claude-haiku-5-5";

// Empty strings (as in .env.example) count as unset.
const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined));

const serverEnvSchema = z.object({
  GITHUB_TOKEN: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_MODEL: optionalString.transform((v) => v ?? DEFAULT_ANTHROPIC_MODEL),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/** Never log or return the values from this function. */
export function getServerEnv(): ServerEnv {
  cached ??= serverEnvSchema.parse(process.env);
  return cached;
}
