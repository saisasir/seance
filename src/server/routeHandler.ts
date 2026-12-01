import "server-only";
import { EngineError } from "@/lib/errors";
import type { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import type { Result } from "@/lib/result";
import { vitalsRequestSchema } from "@/lib/schemas";

export type UrlRouteDeps<T> = {
  /** Prefix for log lines, such as "vitals". */
  name: string;
  run: (url: string) => Promise<Result<T, EngineError>>;
  limiter: SlidingWindowRateLimiter;
  log?: (message: string) => void;
};

const BASE_HEADERS = { "Cache-Control": "no-store" };

function errorResponse(e: EngineError, extraHeaders: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { ...BASE_HEADERS };
  if (e.retryAfterSeconds !== undefined) headers["Retry-After"] = String(e.retryAfterSeconds);
  return Response.json(e.toJSON(), { status: e.status, headers: { ...headers, ...extraHeaders } });
}

/** First x-forwarded-for entry, then x-real-ip. Trust these only behind a proxy that sets them. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return headers.get("x-real-ip")?.trim() || "unknown";
}

/** A request body is `{ "url": "..." }`, and a URL is at most 2,048 characters. 32 KB leaves room for JSON escapes. */
export const MAX_BODY_BYTES = 32 * 1024;

async function readJson(request: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  // Refuse a declared oversize body before reading any of it.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { ok: false };
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return { ok: false };
    return { ok: true, body: JSON.parse(text) };
  } catch (e) {
    // Malformed JSON or an unreadable body is the client's problem: report it as INVALID_REQUEST.
    if (e instanceof SyntaxError || e instanceof TypeError) return { ok: false };
    throw e;
  }
}

/** POST { url } -> rate limit, validate, run, and map the Result to a JSON response. */
export function createUrlRouteHandler<T>(deps: UrlRouteDeps<T>): (request: Request) => Promise<Response> {
  const { name, run, limiter, log = console.error } = deps;

  return async (request) => {
    const decision = limiter.check(clientIp(request.headers));
    if (!decision.allowed) {
      return errorResponse(new EngineError("RATE_LIMITED"), { "Retry-After": String(decision.retryAfterSeconds) });
    }

    try {
      const json = await readJson(request);
      const body = json.ok ? vitalsRequestSchema.safeParse(json.body) : null;
      if (!body?.success) return errorResponse(new EngineError("INVALID_REQUEST"));

      const result = await run(body.data.url);
      if (!result.ok) return errorResponse(result.error);
      return Response.json(result.value, { status: 200, headers: BASE_HEADERS });
    } catch (e) {
      // Log the error type only: messages and causes could contain request data.
      log(`${name}: unexpected ${e instanceof Error ? e.name : typeof e}`);
      return errorResponse(new EngineError("INTERNAL_ERROR"));
    }
  };
}
