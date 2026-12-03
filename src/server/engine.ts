import "server-only";
import { DailyCounter } from "@/lib/dailyCap";
import { SlidingWindowRateLimiter, type RateLimitDecision } from "@/lib/rateLimit";
import type { Report } from "@/lib/report";
import type { SavedReports } from "@/lib/sampleReports";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import type { AlternativesReport } from "@/lib/alternativesCompare";
import { createAlternativesService } from "./alternativesService";
import { createAlternativesVerifier } from "./alternativesVerifier";
import { createAnthropicClient, withDailyCap, type AnthropicClient } from "./anthropic";
import { createAutopsyGenerator, createAutopsyService } from "./autopsyService";
import { createCheckupService } from "./checkupService";
import { createCommunityService } from "./communityService";
import { createCodeStudyService } from "./codeStudyService";
import type { CodeStudyReport, ReadOutcome } from "@/lib/codeStudy";
import { createDepsDevClient } from "./depsDev";
import { createEcosystemService } from "./ecosystemService";
import { createNpmDownloadsClient } from "./npmDownloads";
import { createOsvClient } from "./osv";
import { createOwnDependenciesService } from "./ownDependenciesService";
import type { OwnDependenciesReport } from "@/lib/ownDependencies";
import { createRecoveryPlanService } from "./recoveryPlanService";
import { createTimelineService } from "./timelineService";
import type { ReleaseReport } from "@/lib/releaseHistory";
import type { CommunityReport } from "@/lib/communityFixes";
import type { EcosystemReport } from "@/lib/ecosystem";
import type { PlanReport } from "@/lib/recoveryPlan";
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
  /** Shared with the recovery plan, which reads it (never writes) for the verified alternatives. */
  const reportCache = new TtlCache<Report>(TEN_MINUTES, 500);
  const autopsy = createAutopsyService({
    vitals,
    generator: createAutopsyGenerator({ client: withDailyCap(createAiClient(env, fetch), dailyCap) }),
    alternatives: createAlternativesVerifier({ github }),
    cache: reportCache,
    dailyCap,
    ...(savedReports && { savedReports }),
  });

  /** Report sections that load after the certificate (.kiro/specs/community-fixes). */
  const community = createCommunityService({ vitals, github, cache: new TtlCache<CommunityReport>(TEN_MINUTES, 500) });

  /** The alternatives comparison (.kiro/specs/alternatives-comparison). Reads the report cache, never writes it. */
  /** The repository's own dependency list (.kiro/specs/own-dependencies). Shown inside the ecosystem record. Kept for 10 minutes, complete answers only. */
  const ownDependencies = createOwnDependenciesService({
    github,
    depsDev: createDepsDevClient({ fetch }),
    osv: createOsvClient({ fetch }),
    cache: new TtlCache<OwnDependenciesReport>(TEN_MINUTES, 200),
  });
  const alternatives = createAlternativesService({
    reports: reportCache,
    ...(savedReports && { saved: savedReports }),
    github,
    cache: new TtlCache<AlternativesReport>(TEN_MINUTES, 500),
  });

  /** The release history for the project timeline (.kiro/specs/timeline-history). Kept for 10 minutes, GitHub answers only. */
  const timeline = createTimelineService({ vitals, github, cache: new TtlCache<ReleaseReport>(TEN_MINUTES, 500) });
  /** The ecosystem record (.kiro/specs/ecosystem-record): deps.dev and npm, no key needed. Kept for 30 minutes, complete records only. */
  const ecosystemCache = new TtlCache<EcosystemReport>(30 * 60 * 1000, 500);
  const ecosystem = createEcosystemService({
    vitals,
    depsDev: createDepsDevClient({ fetch }),
    npm: createNpmDownloadsClient({ fetch }),
    cache: ecosystemCache,
  });
  /** The recovery plan (.kiro/specs/recovery-architect). Its own AI client shares the daily counter with the autopsy's. */
  const plan = createRecoveryPlanService({
    vitals,
    community,
    reports: reportCache,
    ecosystem: ecosystemCache,
    client: withDailyCap(createAiClient(env, fetch), dailyCap),
    cache: new TtlCache<PlanReport>(TEN_MINUTES, 200),
    dailyCap,
  });

  /** The code study (.kiro/specs/code-study): one file list and at most 12 files of the default branch. Complete studies only. */
  const codeStudy = createCodeStudyService({
    vitals,
    github,
    cache: new TtlCache<CodeStudyReport>(TEN_MINUTES, 200),
    // File text that was read, so a deeper study does not read the same files again. At most 200 files of 40 KB, so about 8 MB.
    fileCache: new TtlCache<ReadOutcome>(TEN_MINUTES, 200),
  });

  /**
   * Deep and Extensive studies read up to 30 and 50 files, so they are limited like the check-up: 2 a minute per IP and
   * 2 a minute across all callers (a caller can rotate its x-forwarded-for header). The shared ceiling is checked
   * second, so a caller who is already over their own limit does not use up a shared slot.
   */
  const codeDeepPerIp = new SlidingWindowRateLimiter(2, 60 * 1000);
  const codeDeepShared = new SlidingWindowRateLimiter(2, 60 * 1000);
  const codeDeepLimiter = {
    check(ip: string): RateLimitDecision {
      const own = codeDeepPerIp.check(ip);
      return own.allowed ? codeDeepShared.check("all-callers") : own;
    },
  };

  /** The Standard code study: 10 a minute per IP and 15 a minute across all callers, apart from the report sections. */
  const codeStandardPerIp = new SlidingWindowRateLimiter(10, 60 * 1000);
  const codeStandardShared = new SlidingWindowRateLimiter(15, 60 * 1000);
  const codeStandardLimiter = {
    check(ip: string): RateLimitDecision {
      const own = codeStandardPerIp.check(ip);
      return own.allowed ? codeStandardShared.check("all-callers") : own;
    },
  };

  /** Shared by /api/vitals and /api/autopsy: 10 requests per minute per IP across both. */
  const limiter = new SlidingWindowRateLimiter(10, 60 * 1000);

  /**
   * Every plan costs an AI call, so it has the tightest limits: 5 a minute per IP, and 12 a minute across all callers.
   * The shared ceiling matters because a client can rotate its x-forwarded-for header to dodge a per-IP limit. It is
   * checked second, so a caller who is already over their own limit does not use up a shared slot.
   */
  const planPerIp = new SlidingWindowRateLimiter(5, 60 * 1000);
  const planShared = new SlidingWindowRateLimiter(12, 60 * 1000);
  const planLimiter = {
    check(ip: string): RateLimitDecision {
      const own = planPerIp.check(ip);
      return own.allowed ? planShared.check("all-callers") : own;
    },
  };

  /**
   * Shared by the /api/report/* sections, separate from the autopsy limit. 20 a minute per IP: one uncached community
   * request can cost about 20 GitHub calls (9 for the vital signs on another instance, 11 of its own).
   */
  const partsPerIp = new SlidingWindowRateLimiter(20, 60 * 1000);
  /** A caller can rotate x-forwarded-for, so there is also a ceiling across all callers (checked second, like the plan limiter). */
  const partsShared = new SlidingWindowRateLimiter(120, 60 * 1000);
  const partsLimiter = {
    check(ip: string): RateLimitDecision {
      const own = partsPerIp.check(ip);
      return own.allowed ? partsShared.check("all-callers") : own;
    },
  };

  /** The dependency check-up (.kiro/specs/dependency-checkup): deps.dev, OSV and npm, with a few GitHub calls for the riskiest packages. */
  const checkup = createCheckupService({
    depsDev: createDepsDevClient({ fetch }),
    osv: createOsvClient({ fetch }),
    npm: createNpmDownloadsClient({ fetch }),
    github,
    vitals,
    community,
  });
  /**
   * A scan makes up to a few hundred requests, and up to 130 of them go to GitHub, so it has tight limits: 3 a minute
   * per IP, and 5 a minute across all callers (a caller can rotate its x-forwarded-for header). The shared ceiling is
   * checked second, like the plan limiter. At 5 scans a minute the GitHub token's hourly allowance lasts several minutes, not seconds.
   */
  const checkupPerIp = new SlidingWindowRateLimiter(3, 60 * 1000);
  const checkupShared = new SlidingWindowRateLimiter(5, 60 * 1000);
  const checkupLimiter = {
    check(ip: string): RateLimitDecision {
      const own = checkupPerIp.check(ip);
      return own.allowed ? checkupShared.check("all-callers") : own;
    },
  };

  return { github, vitals, autopsy, community, codeStudy, codeDeepLimiter, codeStandardLimiter, alternatives, timeline, ecosystem, ownDependencies, ecosystemCache, plan, checkup, checkupLimiter, limiter, partsLimiter, planLimiter, dailyCap };
}
