import "server-only";
import type { z } from "zod";
import { parseRetryAfterMs, retryWaitMs } from "@/lib/backoff";
import type { Fetched } from "@/lib/ecosystem";
import type { FetchFn } from "./github";
import { MAX_RESPONSE_BYTES, RegistryError, type RegistrySource } from "./registryHttp";

// The POST twin of `getJson` (registryHttp.ts), for OSV's batch query. Same rules from .kiro/steering/external-apis.md:
// fixed host, timeout, no redirects, Zod, typed errors, safe logs, a capped answer. A batch query only reads, so it is retried like a GET.

export type PostJsonOptions<S extends z.ZodType> = {
  fetch: FetchFn;
  source: RegistrySource;
  baseUrl: string;
  /** A path built by code, starting with "/". */
  path: string;
  /** Built by code from validated values. Sent as JSON. */
  body: unknown;
  schema: S;
  timeoutMs: number;
  /** First wait before a retry, doubling each time. 0 turns the wait off (tests). Default 300. */
  retryDelayMs?: number;
};

const MAX_RETRIES = 2;
const MAX_RETRY_WAIT_MS = 2_000;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const isTimeout = (cause: unknown): boolean => cause instanceof Error && (cause.name === "TimeoutError" || cause.name === "AbortError");
const sleep = (ms: number): Promise<void> => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

async function readCapped(res: Response): Promise<string | null> {
  if (res.body === null) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function send<S extends z.ZodType>(o: PostJsonOptions<S>, payload: string): Promise<Response> {
  const wait = { baseMs: o.retryDelayMs ?? 300, capMs: MAX_RETRY_WAIT_MS };
  for (let retries = 0; ; retries++) {
    let res: Response;
    try {
      res = await o.fetch(`${o.baseUrl}${o.path}`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "seance" },
        body: payload,
        signal: AbortSignal.timeout(o.timeoutMs),
        cache: "no-store",
        redirect: "manual",
      });
    } catch (cause) {
      // A timeout is final: each try already has the full limit. Other network errors are tried again.
      if (isTimeout(cause) || retries >= MAX_RETRIES) throw new RegistryError(o.source, "NETWORK_ERROR", null, { cause });
      await sleep(retryWaitMs(retries + 1, wait, Math.random, null));
      continue;
    }
    if (!RETRY_STATUSES.has(res.status) || retries >= MAX_RETRIES) return res;
    const retryAfter = parseRetryAfterMs(res.headers.get("retry-after"), Date.now());
    await res.body?.cancel();
    await sleep(retryWaitMs(retries + 1, wait, Math.random, retryAfter));
  }
}

/** POST and validate. 200 gives `ok`, 404 gives `not-found`, and everything else throws a RegistryError. */
export async function postJson<S extends z.ZodType>(o: PostJsonOptions<S>): Promise<Fetched<z.infer<S>>> {
  let payload: string;
  try {
    payload = JSON.stringify(o.body);
  } catch (cause) {
    throw new RegistryError(o.source, "INVALID_INPUT", null, { cause });
  }
  const res = await send(o, payload);
  if (res.status === 404) {
    await res.body?.cancel();
    return { status: "not-found" };
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new RegistryError(o.source, res.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR", res.status);
  }
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await res.body?.cancel();
    throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status);
  }
  let parsedBody: unknown;
  try {
    const text = await readCapped(res);
    if (text === null) throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status);
    parsedBody = JSON.parse(text);
  } catch (cause) {
    if (cause instanceof RegistryError) throw cause;
    throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status, { cause });
  }
  const parsed = o.schema.safeParse(parsedBody);
  if (!parsed.success) throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status, { cause: parsed.error });
  return { status: "ok", value: parsed.data };
}
