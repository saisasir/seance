import "server-only";
import { z } from "zod";
import { EngineError } from "@/lib/errors";
import type { RateLimitDecision } from "@/lib/rateLimit";
import { parseRepoUrl } from "@/lib/repoUrl";
import { encodeEvent } from "@/lib/ndjson";
import type { CheckupInput, CheckupService } from "./checkupService";
import { clientIp } from "./routeHandler";

// POST /api/checkup: the check-up as a stream of JSON lines (one event per line). See .kiro/specs/dependency-checkup.

/** The body: a manifest, a GitHub URL, or a list from a share link. Exactly one. */
export const MAX_CHECKUP_BODY_BYTES = 256 * 1024;
const ecosystem = z.enum(["NPM", "PYPI"]);
export const checkupRequestSchema = z.union([
  z.strictObject({ manifest: z.string().max(MAX_CHECKUP_BODY_BYTES), filename: z.string().max(120).optional(), includeDev: z.boolean().optional() }),
  z.strictObject({ githubUrl: z.string().max(2048), includeDev: z.boolean().optional() }),
  z.strictObject({ packages: z.array(z.strictObject({ ecosystem, name: z.string().min(1).max(214), version: z.string().max(100).nullable() })).min(1).max(150) }),
]);

export type CheckupHandlerDeps = {
  service: CheckupService;
  limiter: { check(key: string): RateLimitDecision };
  log?: (message: string) => void;
};

const JSON_HEADERS = { "Cache-Control": "no-store" };
const STREAM_HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };

function errorResponse(e: EngineError, extra: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { ...JSON_HEADERS, ...extra };
  if (e.retryAfterSeconds !== undefined) headers["Retry-After"] = String(e.retryAfterSeconds);
  return Response.json(e.toJSON(), { status: e.status, headers });
}

/** The body as text, or null as soon as it passes the cap, counted in bytes. */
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
    if (total > MAX_CHECKUP_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function toInput(body: z.infer<typeof checkupRequestSchema>): CheckupInput {
  if ("manifest" in body) return { kind: "manifest", text: body.manifest, ...(body.filename !== undefined && { filename: body.filename }), includeDev: body.includeDev === true };
  if ("githubUrl" in body) return { kind: "github", url: body.githubUrl, includeDev: body.includeDev === true };
  return { kind: "packages", packages: body.packages };
}

export function createCheckupHandler(deps: CheckupHandlerDeps): (request: Request) => Promise<Response> {
  const { service, limiter, log = console.error } = deps;
  return async (request) => {
    const decision = limiter.check(clientIp(request.headers));
    if (!decision.allowed) return errorResponse(new EngineError("RATE_LIMITED"), { "Retry-After": String(decision.retryAfterSeconds) });

    let input: CheckupInput;
    try {
      const declared = Number(request.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > MAX_CHECKUP_BODY_BYTES) return errorResponse(new EngineError("INVALID_REQUEST"));
      const text = await readCapped(request);
      if (text === null) return errorResponse(new EngineError("INVALID_REQUEST"));
      const parsed = checkupRequestSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return errorResponse(new EngineError("INVALID_REQUEST"));
      input = toInput(parsed.data);
    } catch (e) {
      // Malformed JSON or an unreadable body is the client's problem.
      if (e instanceof SyntaxError || e instanceof TypeError) return errorResponse(new EngineError("INVALID_REQUEST"));
      log(`checkup: unexpected ${e instanceof Error ? e.name : typeof e}`);
      return errorResponse(new EngineError("INTERNAL_ERROR"));
    }
    if (input.kind === "github") {
      const ref = parseRepoUrl(input.url);
      if (!ref.ok) return errorResponse(new EngineError("INVALID_URL", ref.error));
    }

    // The scan stops when the client disconnects: the request signal and a cancelled stream both abort it.
    const abort = new AbortController();
    request.signal.addEventListener("abort", () => abort.abort(), { once: true });
    const events = service.scan(input, abort.signal);
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await events.next();
          if (next.done) controller.close();
          else controller.enqueue(encoder.encode(encodeEvent(next.value)));
        } catch (e) {
          // Log the error type only: a message could hold request data.
          log(`checkup: unexpected ${e instanceof Error ? e.name : typeof e}`);
          controller.enqueue(encoder.encode(encodeEvent({ type: "error", code: "INTERNAL_ERROR" })));
          controller.close();
        }
      },
      async cancel() {
        abort.abort();
        await events.return(undefined);
      },
    });
    return new Response(body, { status: 200, headers: STREAM_HEADERS });
  };
}
