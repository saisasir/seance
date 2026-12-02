import { describe, expect, it, vi } from "vitest";
import type { Fetched } from "@/lib/ecosystem";
import { TtlCache } from "@/lib/ttlCache";
import { createDepsDevClient, DEPS_DEV_BASE_URL, SIX_HOURS } from "./depsDev";
import type { FetchFn } from "./github";
import { createNpmDownloadsClient, NPM_API_BASE_URL } from "./npmDownloads";
import { MAX_RESPONSE_BYTES, RegistryError } from "./registryHttp";

// .kiro/specs/ecosystem-record, Requirement 1. A fake fetch only: nothing here reaches the network.

type Reply = () => Response | Promise<Response>;
const json = (body: unknown, status = 200): Reply => () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const status = (code: number, headers: Record<string, string> = {}): Reply => () => new Response("{}", { status: code, headers });

/** Records every call and answers from a script, or with the same reply every time. */
function fake(...replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, init });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (!reply) throw new Error("no reply scripted");
    return reply();
  };
  return { fetch, calls };
}

async function caught(p: Promise<unknown>): Promise<RegistryError> {
  const e = await p.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(e instanceof RegistryError)) throw new Error(`expected RegistryError, got ${String(e)}`);
  return e;
}

describe("deps.dev client: what it asks for", () => {
  const ask = async (call: (c: ReturnType<typeof createDepsDevClient>) => Promise<unknown>) => {
    const f = fake(json({}));
    await call(createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch }));
    return f.calls[0]!.url;
  };

  it("asks for the project, with the whole id encoded", async () => {
    expect(await ask((c) => c.getProject("acme", "widget"))).toBe(`${DEPS_DEV_BASE_URL}/v3/projects/github.com%2Facme%2Fwidget`);
  });

  it("asks for the packages built from the project, in the form the documentation shows", async () => {
    expect(await ask((c) => c.getProjectVersions("acme", "widget"))).toBe(`${DEPS_DEV_BASE_URL}/v3/projects/github.com%2Facme%2Fwidget:packageversions`);
  });

  it("asks for a package, a version and an advisory, each with every value encoded", async () => {
    expect(await ask((c) => c.getPackage("NPM", "@scope/pkg"))).toBe(`${DEPS_DEV_BASE_URL}/v3/systems/NPM/packages/%40scope%2Fpkg`);
    expect(await ask((c) => c.getVersion("PYPI", "widget", "1.0.0+build"))).toBe(`${DEPS_DEV_BASE_URL}/v3/systems/PYPI/packages/widget/versions/1.0.0%2Bbuild`);
    expect(await ask((c) => c.getAdvisory("GHSA-aaaa-bbbb-cccc"))).toBe(`${DEPS_DEV_BASE_URL}/v3/advisories/GHSA-aaaa-bbbb-cccc`);
  });

  it("sends a fixed host, no credentials, a timeout signal, and refuses redirects", async () => {
    const f = fake(json({}));
    await createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch }).getPackage("NPM", "widget");
    const { url, init } = f.calls[0]!;
    expect(new URL(url).host).toBe("api.deps.dev");
    const headers = new Headers(init.headers);
    expect([...headers.keys()].sort()).toEqual(["accept", "user-agent"]);
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  type Use = (c: ReturnType<typeof createDepsDevClient>) => Promise<unknown>;
  const rows: [string, () => Use][] = [
    ["an owner with a slash", () => (c: ReturnType<typeof createDepsDevClient>) => c.getProject("a/b", "widget")],
    ["a repository with a space", () => (c: ReturnType<typeof createDepsDevClient>) => c.getProject("acme", "wid get")],
    ["a package name with a dot segment", () => (c: ReturnType<typeof createDepsDevClient>) => c.getPackage("NPM", "a/../b")],
    ["a package name with a query", () => (c: ReturnType<typeof createDepsDevClient>) => c.getPackage("NPM", "x?y=1")],
    ["a version with a slash", () => (c: ReturnType<typeof createDepsDevClient>) => c.getVersion("NPM", "widget", "1/2")],
    ["an advisory ID with a slash", () => (c: ReturnType<typeof createDepsDevClient>) => c.getAdvisory("a/b")],
  ];
  it.each(rows)("refuses %s before any request is made", async (_name, make) => {
    const f = fake(json({}));
    const error = await caught(Promise.resolve().then(() => make()(createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch }))));
    expect(error.code).toBe("INVALID_INPUT");
    expect(f.calls).toHaveLength(0);
  });
});

describe("deps.dev client: what it reads", () => {
  it("validates an answer and strips every field it does not use", async () => {
    const f = fake(json({ versions: [{ versionKey: { version: "1.0.0" }, isDefault: true, extra: "x", slsaProvenances: [{ big: "blob" }] }], other: 1 }));
    const result = await createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch }).getPackage("NPM", "widget");
    expect(result).toEqual({ status: "ok", value: { versions: [{ versionKey: { version: "1.0.0" }, isDefault: true }] } });
  });

  it("reads an answer that leaves out empty lists and false flags, as deps.dev does", async () => {
    const result = await createDepsDevClient({ fetch: fake(json({})).fetch }).getVersion("NPM", "widget", "1.0.0");
    expect(result).toEqual({ status: "ok", value: {} });
  });

  it("reads a Scorecard", async () => {
    const body = { scorecard: { date: "2026-06-01T00:00:00Z", overallScore: 7.2, checks: [{ name: "Maintained", score: 10, reason: "x" }] } };
    const result = await createDepsDevClient({ retryDelayMs: 0, fetch: fake(json(body)).fetch }).getProject("acme", "widget");
    expect(result).toEqual({ status: "ok", value: { scorecard: { date: "2026-06-01T00:00:00Z", overallScore: 7.2, checks: [{ name: "Maintained", score: 10 }] } } });
  });
});

describe("failures are typed, and a 404 is an answer", () => {
  const deps = (reply: Reply) => createDepsDevClient({ retryDelayMs: 0, fetch: fake(reply).fetch }).getPackage("NPM", "widget");
  const npm = (reply: Reply) => createNpmDownloadsClient({ retryDelayMs: 0, fetch: fake(reply).fetch }).getWeekly("widget");

  it.each([
    ["deps.dev", deps],
    ["npm", npm],
  ] as const)("%s: a 404 is not-found, not an error", async (_name, call) => {
    expect(await call(status(404))).toEqual({ status: "not-found" });
  });

  it.each([
    ["deps.dev", deps],
    ["npm", npm],
  ] as const)("%s: 429 is RATE_LIMITED, and other failures are UPSTREAM_ERROR", async (source, call) => {
    const limited = await caught(call(status(429)));
    expect(limited).toMatchObject({ code: "RATE_LIMITED", status: 429, source });
    for (const code of [400, 403, 500, 502, 503]) expect(await caught(call(status(code)))).toMatchObject({ code: "UPSTREAM_ERROR", status: code });
  });

  it.each([
    ["deps.dev", deps],
    ["npm", npm],
  ] as const)("%s: a redirect is not followed and is an error", async (_name, call) => {
    expect(await caught(call(status(301, { Location: "https://evil.example/" })))).toMatchObject({ code: "UPSTREAM_ERROR", status: 301 });
  });

  it.each([
    ["deps.dev", deps],
    ["npm", npm],
  ] as const)("%s: a body that is not JSON, or has the wrong shape, is UPSTREAM_ERROR", async (_name, call) => {
    expect((await caught(call(() => new Response("<html>oops</html>", { status: 200 })))).code).toBe("UPSTREAM_ERROR");
    expect((await caught(call(json({ downloads: "many", versions: "no" })))).code).toBe("UPSTREAM_ERROR");
  });

  it.each([
    ["deps.dev", deps],
    ["npm", npm],
  ] as const)("%s: a thrown fetch is NETWORK_ERROR", async (_name, call) => {
    expect(await caught(call(() => Promise.reject(new TypeError("fetch failed"))))).toMatchObject({ code: "NETWORK_ERROR", status: null });
  });

  it("an answer that is too large is refused, by its declared size and by its real size", async () => {
    const declared = status(200, { "content-length": String(MAX_RESPONSE_BYTES + 1) });
    expect((await caught(createDepsDevClient({ retryDelayMs: 0, fetch: fake(declared).fetch }).getPackage("NPM", "widget"))).code).toBe("UPSTREAM_ERROR");
    const big = () => new Response(`{"versions":[],"pad":"${"x".repeat(MAX_RESPONSE_BYTES)}"}`, { status: 200 });
    expect((await caught(createDepsDevClient({ retryDelayMs: 0, fetch: fake(big).fetch }).getPackage("NPM", "widget"))).code).toBe("UPSTREAM_ERROR");
  });

  // Review finding: the size was checked only after the whole body was read, and counted characters, not bytes.
  it("stops reading a chunked answer with no content-length once it passes the cap, counted in bytes", async () => {
    let chunksRead = 0;
    const chunk = new TextEncoder().encode("é".repeat(MAX_RESPONSE_BYTES / 4)); // 2 bytes per character
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksRead += 1;
        controller.enqueue(chunk);
      },
    });
    const endless = () => new Response(stream, { status: 200 });
    expect((await caught(createDepsDevClient({ retryDelayMs: 0, fetch: fake(endless).fetch }).getPackage("NPM", "widget"))).code).toBe("UPSTREAM_ERROR");
    // 2 MB per chunk: the third chunk passes 4 MB. An endless stream is never read to its end.
    expect(chunksRead).toBeLessThanOrEqual(4);
  });
  it("refuses an answer that is small in characters but over the cap in bytes", async () => {
    const wide = () => new Response(`{"versions":[],"pad":"${"é".repeat(MAX_RESPONSE_BYTES / 2)}"}`, { status: 200 });
    expect((await caught(createDepsDevClient({ retryDelayMs: 0, fetch: fake(wide).fetch }).getPackage("NPM", "widget"))).code).toBe("UPSTREAM_ERROR");
  });
  // Review finding: "." and ".." survive encodeURIComponent, and a URL path resolves them away.
  it.each([".", ".."])("refuses the version and the advisory ID %j before any request", async (value) => {
    const f = fake(json({}));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    expect((await caught(Promise.resolve().then(() => client.getVersion("NPM", "widget", value)))).code).toBe("INVALID_INPUT");
    expect((await caught(Promise.resolve().then(() => client.getAdvisory(value)))).code).toBe("INVALID_INPUT");
    expect(f.calls).toHaveLength(0);
  });
  it("a request that takes too long is stopped by its timeout", async () => {
    const slow: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError"))));
    expect((await caught(createDepsDevClient({ fetch: slow, timeoutMs: 20 }).getPackage("NPM", "widget"))).code).toBe("NETWORK_ERROR");
  });

  it("an error's message holds the source, the code and the status, and nothing from the answer", async () => {
    const secretish = () => new Response("an error body that must not be logged: sk-test-key-123456", { status: 500 });
    const error = await caught(deps(secretish));
    expect(error.message).toBe("deps.dev request failed: UPSTREAM_ERROR (HTTP 500)");
    expect(String(error.cause ?? "")).not.toContain("sk-test");
  });
});

describe("deps.dev client: the six-hour cache", () => {
  const clock = () => {
    const state = { now: 1_000_000 };
    return { state, cache: new TtlCache<Fetched<unknown>>(SIX_HOURS, 50, () => state.now) };
  };

  it("answers a repeat request from the cache", async () => {
    const f = fake(json({ versions: [] }));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    const a = await client.getPackage("NPM", "widget");
    const b = await client.getPackage("NPM", "widget");
    expect(b).toEqual(a);
    expect(f.calls).toHaveLength(1);
  });

  it("caches a 404 too, which is an answer", async () => {
    const f = fake(status(404));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    await client.getProject("acme", "widget");
    expect(await client.getProject("acme", "widget")).toEqual({ status: "not-found" });
    expect(f.calls).toHaveLength(1);
  });

  it("never caches a failure, so the next request tries again", async () => {
    // The first request is sent three times (one try, two retries) and fails. The next one is a new request.
    const f = fake(status(503), status(503), status(503), json({ versions: [] }));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    await caught(client.getPackage("NPM", "widget"));
    expect((await client.getPackage("NPM", "widget")).status).toBe("ok");
    expect(f.calls).toHaveLength(4);
  });

  it("keeps different requests apart", async () => {
    const f = fake(json({}));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    await client.getPackage("NPM", "a");
    await client.getPackage("NPM", "b");
    await client.getPackage("PYPI", "a");
    expect(f.calls).toHaveLength(3);
  });

  it("asks again after six hours, and not before", async () => {
    const { state, cache } = clock();
    const f = fake(json({}));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch, cache });
    await client.getPackage("NPM", "widget");
    state.now += SIX_HOURS - 1;
    await client.getPackage("NPM", "widget");
    expect(f.calls).toHaveLength(1);
    state.now += 2;
    await client.getPackage("NPM", "widget");
    expect(f.calls).toHaveLength(2);
  });
});

describe("npm downloads client", () => {
  const url = async (name: string) => {
    const f = fake(json({ downloads: 1 }));
    await createNpmDownloadsClient({ retryDelayMs: 0, fetch: f.fetch }).getWeekly(name);
    return f.calls[0]!.url;
  };

  it("asks for the last week, keeping the @ and the / of a scoped name", async () => {
    expect(await url("express")).toBe(`${NPM_API_BASE_URL}/downloads/point/last-week/express`);
    expect(await url("@slack/client")).toBe(`${NPM_API_BASE_URL}/downloads/point/last-week/@slack/client`);
  });

  it("encodes every other character", async () => {
    expect(await url("a+b~c")).toBe(`${NPM_API_BASE_URL}/downloads/point/last-week/a%2Bb~c`);
  });

  it("returns the number of downloads", async () => {
    const f = fake(json({ downloads: 31623, start: "2026-06-01", end: "2026-06-07", package: "express" }));
    expect(await createNpmDownloadsClient({ retryDelayMs: 0, fetch: f.fetch }).getWeekly("express")).toEqual({ status: "ok", value: 31623 });
  });

  it("refuses an unsafe name before any request is made", async () => {
    const f = fake(json({ downloads: 1 }));
    const client = createNpmDownloadsClient({ retryDelayMs: 0, fetch: f.fetch });
    for (const bad of ["", "a b", "../x", "a//b", "x?y=1"]) expect((await caught(client.getWeekly(bad))).code).toBe("INVALID_INPUT");
    expect(f.calls).toHaveLength(0);
  });

  it("sends a fixed host, no credentials, and refuses redirects", async () => {
    const f = fake(json({ downloads: 1 }));
    await createNpmDownloadsClient({ retryDelayMs: 0, fetch: f.fetch }).getWeekly("express");
    expect(new URL(f.calls[0]!.url).host).toBe("api.npmjs.org");
    expect([...new Headers(f.calls[0]!.init.headers).keys()].sort()).toEqual(["accept", "user-agent"]);
    expect(f.calls[0]!.init.redirect).toBe("manual");
  });

  it("is not affected by a vi mock left over from another test", () => {
    expect(vi.isMockFunction(globalThis.fetch)).toBe(false);
  });
});
// Findings from the test-reviewer: the default timeout, and a bad body on every deps.dev request.
describe("registry clients: timeout and bad bodies", () => {
  it("gives every request a 10 second timeout unless told otherwise, for both clients", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    try {
      const f = fake(json({ downloads: 5 }));
      await createNpmDownloadsClient({ retryDelayMs: 0, fetch: f.fetch }).getWeekly("widget");
      await createDepsDevClient({ fetch: fake(json({})).fetch }).getPackage("NPM", "widget");
      expect(spy.mock.calls.map(([ms]) => ms)).toEqual([10_000, 10_000]);
    } finally {
      spy.mockRestore();
    }
  });
  it("stops a slow npm request with its timeout", async () => {
    const slow: FetchFn = (_url, init) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError"))));
    expect((await caught(createNpmDownloadsClient({ fetch: slow, timeoutMs: 20 }).getWeekly("widget"))).code).toBe("NETWORK_ERROR");
  });
  it.each([
    ["getProject", (c: ReturnType<typeof createDepsDevClient>) => c.getProject("acme", "widget"), { scorecard: { checks: [{ name: "x" }] } }],
    ["getProjectVersions", (c: ReturnType<typeof createDepsDevClient>) => c.getProjectVersions("acme", "widget"), { versions: [{ versionKey: {} }] }],
    ["getVersion", (c: ReturnType<typeof createDepsDevClient>) => c.getVersion("NPM", "widget", "1.0.0"), { advisoryKeys: "none" }],
    ["getAdvisory", (c: ReturnType<typeof createDepsDevClient>) => c.getAdvisory("GHSA-aaaa-bbbb-cccc"), { cvss3Score: "high" }],
  ])("%s refuses a body that does not match its schema, and does not cache it", async (_name, call, body) => {
    const f = fake(json(body));
    const client = createDepsDevClient({ retryDelayMs: 0, fetch: f.fetch });
    expect((await caught(call(client))).code).toBe("UPSTREAM_ERROR");
    await caught(call(client));
    expect(f.calls).toHaveLength(2);
  });
});