import "server-only";
import type { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { createUrlRouteHandler } from "./routeHandler";
import type { VitalsService } from "./vitalsService";

export { clientIp } from "./routeHandler";

export type VitalsHandlerDeps = {
  service: VitalsService;
  limiter: SlidingWindowRateLimiter;
  log?: (message: string) => void;
};

export function createVitalsHandler(deps: VitalsHandlerDeps): (request: Request) => Promise<Response> {
  const { service, limiter, log } = deps;
  return createUrlRouteHandler({ name: "vitals", run: (url) => service.getVitals(url), limiter, ...(log && { log }) });
}
