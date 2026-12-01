import "server-only";
import type { z } from "zod";
import type { Fetched } from "@/lib/ecosystem";
import type { FetchFn } from "./github";

// One careful way to read JSON from a package registry. Used by the deps.dev and npm clients.
// Rules from .kiro/steering/external-apis.md: fixed host, timeout, no redirects, Zod, typed errors, safe logs.

export type RegistrySource = "deps.dev" | "npm";
export type RegistryErrorCode = "RATE_LIMITED" | "UPSTREAM_ERROR" | "NETWORK_ERROR" | "INVALID_INPUT";

export class RegistryError extends Error {
  readonly source: RegistrySource;
  readonly code: RegistryErrorCode;
  /** HTTP status, or null when there was no response or the input never reached the network. */
  readonly status: number | null;

  constructor(source: RegistrySource, code: RegistryErrorCode, status: number | null = null, options?: { cause?: unknown }) {
    super(`${source} request failed: ${code}${status === null ? "" : ` (HTTP ${status})`}`, options);
    this.name = "RegistryError";
    this.source = source;
    this.code = code;
    this.status = status;
  }
}

/** The largest answer that is read. A registry answer for one package is far smaller. */
export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export type GetJsonOptions<S extends z.ZodType> = {
  fetch: FetchFn;
  source: RegistrySource;
  baseUrl: string;
  /** A path built by code from validated values, starting with "/". */
  path: string;
  schema: S;
  timeoutMs: number;
};

/** The body as text, or null as soon as it passes the cap, counted in bytes. */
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

/**
 * GET and validate. 200 gives `ok`, 404 gives `not-found` (a fact: that source does not know it), and everything
 * else throws a RegistryError. A redirect is not followed, so the request can never leave the fixed host.
 */
export async function getJson<S extends z.ZodType>(o: GetJsonOptions<S>): Promise<Fetched<z.infer<S>>> {
  let res: Response;
  try {
    res = await o.fetch(`${o.baseUrl}${o.path}`, {
      headers: { Accept: "application/json", "User-Agent": "seance" },
      signal: AbortSignal.timeout(o.timeoutMs),
      cache: "no-store",
      redirect: "manual",
    });
  } catch (cause) {
    // fetch only throws for network failures and timeouts.
    throw new RegistryError(o.source, "NETWORK_ERROR", null, { cause });
  }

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

  let body: unknown;
  try {
    // Read as a stream and count bytes, so a chunked answer with no content-length is never held in memory in full.
    const text = await readCapped(res);
    if (text === null) throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status);
    body = JSON.parse(text);
  } catch (cause) {
    if (cause instanceof RegistryError) throw cause;
    throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status, { cause });
  }

  const parsed = o.schema.safeParse(body);
  if (!parsed.success) throw new RegistryError(o.source, "UPSTREAM_ERROR", res.status, { cause: parsed.error });
  return { status: "ok", value: parsed.data };
}
