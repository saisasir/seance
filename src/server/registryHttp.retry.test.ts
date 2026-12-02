import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { FetchFn } from "./github";
import { getJson, RegistryError } from "./registryHttp";

// A registry answer that is a short outage (500, 502, 503, 504), a rate limit (429) or a dropped connection is tried
// again, up to twice, with a growing wait. A timeout, a 404 and other 4xx answers are not. See .kiro/specs/reliability-retry.
const schema = z.object({ ok: z.boolean() });
const good = () => Response.json({ ok: true });
const status = (code: number, headers?: Record<string, string>) => () => new Response(null, { status: code, ...(headers && { headers }) });

function script(...steps: (() => Response | Promise<Response>)[]) {
  let n = 0;
  const fetch: FetchFn = async () => {
    const step = steps[Math.min(n, steps.length - 1)]!;
    n += 1;
    return step();
  };
  return { fetch, count: () => n };
}
const run = (fetch: FetchFn, retryDelayMs = 0) =>
  getJson({ fetch, source: "deps.dev", baseUrl: "https://api.deps.dev", path: "/v3/x", schema, timeoutMs: 1000, retryDelayMs });
const failure = async (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e);

describe("registry requests are retried", () => {
  it.each([429, 500, 502, 503, 504])("a %i then a good answer gives the answer", async (code) => {
    const s = script(status(code), good);
    expect(await run(s.fetch)).toEqual({ status: "ok", value: { ok: true } });
    expect(s.count()).toBe(2);
  });
  it("a dropped connection then a good answer gives the answer", async () => {
    const s = script(() => Promise.reject(new TypeError("fetch failed")), good);
    expect(await run(s.fetch)).toEqual({ status: "ok", value: { ok: true } });
    expect(s.count()).toBe(2);
  });
  it("gives up after two retries, with the status of the last answer", async () => {
    const s = script(status(503));
    const e = await failure(run(s.fetch));
    expect(e).toBeInstanceOf(RegistryError);
    expect(e).toMatchObject({ code: "UPSTREAM_ERROR", status: 503 });
    expect(s.count()).toBe(3);
  });
  it("keeps the RATE_LIMITED code when 429 lasts", async () => {
    const s = script(status(429));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "RATE_LIMITED", status: 429 });
    expect(s.count()).toBe(3);
  });
  it("keeps the NETWORK_ERROR code when the connection keeps dropping", async () => {
    const s = script(() => Promise.reject(new TypeError("fetch failed")));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "NETWORK_ERROR", status: null });
    expect(s.count()).toBe(3);
  });
});

describe("registry requests that are not retried", () => {
  it.each([400, 401, 403, 404, 410])("a %i is sent once", async (code) => {
    const s = script(status(code));
    await failure(run(s.fetch));
    expect(s.count()).toBe(1);
  });
  it("a timeout is sent once, because every try has the full time limit", async () => {
    const s = script(() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "NETWORK_ERROR" });
    expect(s.count()).toBe(1);
  });
  it("a bad body is sent once", async () => {
    const s = script(() => Response.json({ ok: "yes" }));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "UPSTREAM_ERROR" });
    expect(s.count()).toBe(1);
  });
});

describe("how long it waits", () => {
  it("doubles the wait for the second retry", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    try {
      const s = script(status(503));
      const pending = failure(run(s.fetch, 300));
      await vi.advanceTimersByTimeAsync(299);
      expect(s.count()).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.count()).toBe(2);
      await vi.advanceTimersByTimeAsync(599);
      expect(s.count()).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(s.count()).toBe(3);
      await pending;
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
  it("honours Retry-After, capped at 2 seconds", async () => {
    vi.useFakeTimers();
    try {
      const s = script(status(429, { "retry-after": "120" }), good);
      const pending = run(s.fetch, 300);
      await vi.advanceTimersByTimeAsync(1999);
      expect(s.count()).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(s.count()).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
