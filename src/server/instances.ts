import "server-only";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createAnthropicClient } from "./anthropic";
import { createAutopsyGenerator, createAutopsyService, type AutopsyReport } from "./autopsyService";
import { getServerEnv } from "./env";
import { createGitHubClient } from "./github";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsHandler } from "./vitalsHandler";
import { createVitalsService } from "./vitalsService";

// Module-level state: one set of caches and one limiter per server instance.
const TEN_MINUTES = 10 * 60 * 1000;
const env = getServerEnv();
const realFetch = (url: string, init: RequestInit) => fetch(url, init);

/** Shared by /api/vitals and /api/autopsy: 10 requests per minute per IP across both. */
const limiter = new SlidingWindowRateLimiter(10, 60 * 1000);

const vitalsService = createVitalsService({
  github: createGitHubClient({ fetch: realFetch, token: env.GITHUB_TOKEN }),
  cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500),
});

const autopsyService = createAutopsyService({
  vitals: vitalsService,
  generator: createAutopsyGenerator({
    client: createAnthropicClient({ fetch: realFetch, apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL }),
  }),
  cache: new TtlCache<AutopsyReport>(TEN_MINUTES, 500),
});

export const vitalsHandler = createVitalsHandler({ service: vitalsService, limiter });

export const autopsyHandler = createUrlRouteHandler({
  name: "autopsy",
  run: (url) => autopsyService.getAutopsy(url),
  limiter,
});
