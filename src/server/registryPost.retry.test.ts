import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { FetchFn } from "./github";
import { RegistryError } from "./registryHttp";
import { postJson } from "./registryPost";

// The OSV helper retries like the GET helper does (.kiro/specs/reliability-retry): 429 and 5xx and dropped connections
// are tried again up to twice, a timeout, a 404, other 4xx and a bad body are not, and the same body is sent each time.
const schema = z.object({ ok: z.boolean() });
const good = () => Response.json({ ok: true });
const status = (code: number, headers?: Record<string, string>) => () => new Response(null, { status: code, ...(headers && { headers }) });

function script(...steps: (() => Response | Promise<Response>)[]) {
  const bodies: string[] = [];
  const methods: (string | undefined)[] = [];
  let n = 0;
  const fetch: FetchFn = async (_url, init) => {
    bodies.push(String(init.body));
    methods.push(init.method);
    const step = steps[Math.min(n, steps.length - 1)]!;
    n += 1;
    return step();
  };
  return { fetch, count: () => n, bodies, methods };
}
const run = (fetch: FetchFn, retryDelayMs = 0) =>
  postJson({ fetch, source: "osv.dev", baseUrl: "https://api.osv.dev", path: "/v1/querybatch", body: { queries: [{ a: 1 }] }, schema, timeoutMs: 1000, retryDelayMs });
const failure = async (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e);

describe("postJson retries", () => {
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
  it("sends the same POST body every time", async () => {
    const s = script(status(503), status(503), good);
    await run(s.fetch);
    expect(s.count()).toBe(3);
    expect(new Set(s.bodies).size).toBe(1);
    expect(s.methods.every((m) => m === "POST")).toBe(true);
  });
  it("gives up after two retries, keeping the RATE_LIMITED code and the status when 429 lasts", async () => {
    const s = script(status(429));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "RATE_LIMITED", status: 429 });
    expect(s.count()).toBe(3);
  });
  it("gives up after two retries on a lasting outage, with UPSTREAM_ERROR and the status", async () => {
    const s = script(status(503));
    const e = await failure(run(s.fetch));
    expect(e).toBeInstanceOf(RegistryError);
    expect(e).toMatchObject({ code: "UPSTREAM_ERROR", status: 503 });
    expect(s.count()).toBe(3);
  });
  it("keeps the NETWORK_ERROR code when the connection keeps dropping", async () => {
    const s = script(() => Promise.reject(new TypeError("fetch failed")));
    expect(await failure(run(s.fetch))).toMatchObject({ code: "NETWORK_ERROR", status: null });
    expect(s.count()).toBe(3);
  });
});

describe("postJson answers that are not retried", () => {
  it.each([400, 401, 403, 410])("a %i is sent once", async (code) => {
    const s = script(status(code));
    expect(await failure(run(s.fetch))).toBeInstanceOf(RegistryError);
    expect(s.count()).toBe(1);
  });
  it("a 404 is a fact, not an error, and is sent once", async () => {
    const s = script(status(404));
    expect(await run(s.fetch)).toEqual({ status: "not-found" });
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

describe("postJson waits", () => {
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