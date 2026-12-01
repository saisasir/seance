import "server-only";
import { DailyCounter } from "@/lib/dailyCap";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import type { Report } from "@/lib/report";
import type { SavedReports } from "@/lib/sampleReports";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createAlternativesVerifier } from "./alternativesVerifier";
import { createAnthropicClient, withDailyCap, type AnthropicClient } from "./anthropic";
import { createAutopsyGenerator, createAutopsyService } from "./autopsyService";
import { createCommunityService } from "./communityService";
import type { CommunityReport } from "@/lib/communityFixes";
import type { ServerEnv } from "./env";
import { createGeminiClient } from "./gemini";
import { createGitHubClient, type FetchFn } from "./github";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;

/** The AI client for the provider chosen in AI_PROVIDER. Google's free tier is the default. */
export function createAiClient(env: ServerEnv, fetch: FetchFn): AnthropicClient {
  if (env.AI_PROVIDER === "anthropic") {
    return createAnthropicClient({ fetch, apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL });
  }
  return createGeminiClient({ fetch, apiKey: env.GOOGLE_API_KEY, model: env.GOOGLE_MODEL });
}

/**
 * Wires the engine from env values. The API routes use one engine per server instance.
 * scripts/generate-samples.ts and benchmark/run.ts build their own with the same wiring.
 */
export function createEngine(options: { env: ServerEnv; fetch: FetchFn; savedReports?: SavedReports }) {
  const { env, fetch, savedReports } = options;
  const github = createGitHubClient({ fetch, token: env.GITHUB_TOKEN });
  const dailyCap = new DailyCounter(env.DAILY_AI_LIMIT);

  const vitals = createVitalsService({ github, cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500) });
  const autopsy = createAutopsyService({
    vitals,
    generator: createAutopsyGenerator({ client: withDailyCap(createAiClient(env, fetch), dailyCap) }),
    alternatives: createAlternativesVerifier({ github }),
    cache: new TtlCache<Report>(TEN_MINUTES, 500),
    dailyCap,
    ...(savedReports && { savedReports }),
  });

  /** Report sections that load after the certificate (.kiro/specs/community-fixes). */
  const community = createCommunityService({ vitals, github, cache: new TtlCache<CommunityReport>(TEN_MINUTES, 500) });

  /** Shared by /api/vitals and /api/autopsy: 10 requests per minute per IP across both. */
  const limiter = new SlidingWindowRateLimiter(10, 60 * 1000);

  /**
   * Shared by the /api/report/* sections, separate from the autopsy limit. 20 a minute per IP: one uncached community
   * request can cost about 20 GitHub calls (9 for the vital signs on another instance, 11 of its own).
   */
  const partsLimiter = new SlidingWindowRateLimiter(20, 60 * 1000);

  return { github, vitals, autopsy, community, limiter, partsLimiter, dailyCap };
}
