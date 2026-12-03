import "server-only";
import { codeDeepRequestSchema } from "@/lib/codeStudy";
import { savedExampleReports } from "@/lib/sampleReports";
import { createEngine } from "./engine";
import { getServerEnv, warnIfGitHubTokenMissing } from "./env";
import { createCheckupHandler } from "./checkupHandler";
import { createHealthHandler } from "./health";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsHandler } from "./vitalsHandler";

// Module-level state: one engine (caches, limiter, daily cap) per server instance.
const env = getServerEnv();
warnIfGitHubTokenMissing(env);

const engine = createEngine({
  env,
  fetch: (url, init) => fetch(url, init),
  savedReports: savedExampleReports,
});

export const vitalsHandler = createVitalsHandler({ service: engine.vitals, limiter: engine.limiter });

export const autopsyHandler = createUrlRouteHandler({
  name: "autopsy",
  run: (url) => engine.autopsy.getAutopsy(url),
  limiter: engine.limiter,
});

export const communityHandler = createUrlRouteHandler({
  name: "community",
  run: (url) => engine.community.getCommunity(url),
  limiter: engine.partsLimiter,
});

export const codeHandler = createUrlRouteHandler({
  name: "code",
  run: (url) => engine.codeStudy.getCodeStudy(url),
  limiter: engine.codeStandardLimiter,
});

export const codeDeepHandler = createUrlRouteHandler({
  name: "code-deep",
  schema: codeDeepRequestSchema,
  run: (url, body) => engine.codeStudy.getCodeStudy(url, body.mode),
  limiter: engine.codeDeepLimiter,
});

export const alternativesHandler = createUrlRouteHandler({
  name: "alternatives",
  run: (url) => engine.alternatives.getAlternatives(url),
  limiter: engine.partsLimiter,
});
export const timelineHandler = createUrlRouteHandler({
  name: "timeline",
  run: (url) => engine.timeline.getTimeline(url),
  limiter: engine.partsLimiter,
});
export const dependenciesHandler = createUrlRouteHandler({
  name: "dependencies",
  run: (url) => engine.ownDependencies.getDependencies(url),
  limiter: engine.partsLimiter,
});
export const ecosystemHandler = createUrlRouteHandler({
  name: "ecosystem",
  run: (url) => engine.ecosystem.getEcosystem(url),
  limiter: engine.partsLimiter,
});
export const planHandler = createUrlRouteHandler({
  name: "plan",
  run: (url) => engine.plan.getPlan(url),
  limiter: engine.planLimiter,
});

export const checkupHandler = createCheckupHandler({ service: engine.checkup, limiter: engine.checkupLimiter });
export const healthHandler = createHealthHandler({ env });
