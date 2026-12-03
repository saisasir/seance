import "server-only";
import { EngineError } from "@/lib/errors";
import type { RateLimitDecision } from "@/lib/rateLimit";
import type { Result } from "@/lib/result";
import { vitalsRequestSchema } from "@/lib/schemas";

/** Anything that can check a request body and give back its fields. A Zod schema fits. */
export type UrlRouteSchema<B> = { safeParse(input: unknown): { success: true; data: B } | { success: false } };

export type UrlRouteDeps<T, B extends { url: string } = { url: string }> = {
  /** Prefix for log lines, such as "vitals". */
  name: string;
  /** The body check. Without one, the body must be `{ url }`. */
  schema?: UrlRouteSchema<B>;
  run: (url: string, body: B) => Promise<Result<T, EngineError>>;
  /** Any object that can decide yes or no for a key: a sliding window, or several of them layered. */
  limiter: { check(key: string): RateLimitDecision };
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

/**
 * Reads the body as text, and stops as soon as it passes the cap, counted in bytes. A body sent in chunks with no
 * content-length is therefore never held in memory in full. Returns null when the body is too big.
 */
async function readCapped(request: Request): Promise<string | null> {
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function readJson(request: Request): Promise<{ ok: true; body: unknown } | { ok: false }> {
  // Refuse a declared oversize body before reading any of it.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { ok: false };
  try {
    const text = await readCapped(request);
    if (text === null) return { ok: false };
    return { ok: true, body: JSON.parse(text) };
  } catch (e) {
    // Malformed JSON or an unreadable body is the client's problem: report it as INVALID_REQUEST.
    if (e instanceof SyntaxError || e instanceof TypeError) return { ok: false };
    throw e;
  }
}

/** POST { url } -> rate limit, validate, run, and map the Result to a JSON response. */
export function createUrlRouteHandler<T, B extends { url: string } = { url: string }>(deps: UrlRouteDeps<T, B>): (request: Request) => Promise<Response> {
  const { name, run, limiter, log = console.error } = deps;
  const schema = (deps.schema ?? vitalsRequestSchema) as UrlRouteSchema<B>;

  return async (request) => {
    const decision = limiter.check(clientIp(request.headers));
    if (!decision.allowed) {
      return errorResponse(new EngineError("RATE_LIMITED"), { "Retry-After": String(decision.retryAfterSeconds) });
    }

    try {
      const json = await readJson(request);
      const body = json.ok ? schema.safeParse(json.body) : null;
      if (!body?.success) return errorResponse(new EngineError("INVALID_REQUEST"));

      const result = await run(body.data.url, body.data);
      if (!result.ok) return errorResponse(result.error);
      return Response.json(result.value, { status: 200, headers: BASE_HEADERS });
    } catch (e) {
      // Log the error type only: messages and causes could contain request data.
      log(`${name}: unexpected ${e instanceof Error ? e.name : typeof e}`);
      return errorResponse(new EngineError("INTERNAL_ERROR"));
    }
  };
}
