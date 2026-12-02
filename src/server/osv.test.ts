import { describe, expect, it, vi } from "vitest";
import type { FetchFn } from "./github";
import { createOsvClient, OSV_BASE_URL, type OsvQuery } from "./osv";
import { RegistryError } from "./registryHttp";

// .kiro/specs/dependency-checkup, Requirement 6.2. A fake fetch only: nothing here reaches the network.
type Reply = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function fake(reply: Reply) {
  const calls: { url: string; init: RequestInit; body: unknown }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, init, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    return reply(url, init);
  };
  return { fetch, calls };
}
const q = (name: string, version = "1.0.0", ecosystem: OsvQuery["ecosystem"] = "NPM"): OsvQuery => ({ ecosystem, name, version });
const client = (f: ReturnType<typeof fake>, log = vi.fn()) => createOsvClient({ fetch: f.fetch, retryDelayMs: 0, log });
/** An OSV answer that lists `n` vulns for the queries named in `withVulns`, and nothing for the rest. */
const answer = (queries: number, withVulns: Record<number, string[]> = {}) => ({ results: Array.from({ length: queries }, (_, i) => (withVulns[i] ? { vulns: withVulns[i]!.map((id) => ({ id })) } : {})) });

describe("OSV client: querybatch", () => {
  it("POSTs to the fixed host with the package, the ecosystem name OSV uses, and the version", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length)));
    await client(f).queryBatch([q("left-pad", "1.3.0"), q("flask", "2.0.1", "PYPI")]);
    expect(f.calls).toHaveLength(1);
    const { url, init, body } = f.calls[0]!;
    expect(url).toBe(`${OSV_BASE_URL}/v1/querybatch`);
    expect(new URL(url).host).toBe("api.osv.dev");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(body).toEqual({
      queries: [
        { package: { name: "left-pad", ecosystem: "npm" }, version: "1.3.0" },
        { package: { name: "flask", ecosystem: "PyPI" }, version: "2.0.1" },
      ],
    });
  });
  it("an answer with no vulns is 'none found' (count 0), which is not 'unknown' (null)", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length, { 1: ["GHSA-aaaa-bbbb-cccc", "CVE-2020-1"] })));
    const r = await client(f).queryBatch([q("a"), q("b")]);
    expect(r[0]).toEqual({ count: 0, ids: [] });
    expect(r[1]).toEqual({ count: 2, ids: ["GHSA-aaaa-bbbb-cccc", "CVE-2020-1"] });
  });
  it("a failed request gives null (unknown) for every query in the batch, and logs one safe line", async () => {
    const log = vi.fn();
    const f = fake(() => new Response("secret body", { status: 500 }));
    const r = await client(f, log).queryBatch([q("a"), q("b")]);
    expect(r).toEqual([null, null]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toMatch(/^osv: batch unavailable code=UPSTREAM_ERROR status=500$/);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret body");
  });
  it("a network error and a malformed body both give null", async () => {
    const down = fake(() => Promise.reject(new TypeError("boom")));
    expect(await client(down).queryBatch([q("a")])).toEqual([null]);
    const junk = fake(() => json({ results: "nope" }));
    expect(await client(junk).queryBatch([q("a")])).toEqual([null]);
  });
  it("an answer with the wrong number of results is not trusted", async () => {
    const f = fake(() => json(answer(1)));
    expect(await client(f).queryBatch([q("a"), q("b")])).toEqual([null, null]);
  });
  it("sends at most 100 queries in one request", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length)));
    const queries = Array.from({ length: 250 }, (_, i) => q(`p${i}`));
    const r = await client(f).queryBatch(queries);
    expect(f.calls.map((c) => (c.body as { queries: unknown[] }).queries.length)).toEqual([100, 100, 50]);
    expect(r).toHaveLength(250);
    expect(r.every((x) => x?.count === 0)).toBe(true);
  });
  it("one failed batch leaves only its own queries unknown", async () => {
    // The second batch (it holds p100) fails every time, so its retries fail too.
    const f = fake((_u, init) => (String(init.body).includes('"p100"') ? new Response("{}", { status: 500 }) : json(answer(JSON.parse(init.body as string).queries.length))));
    const r = await client(f).queryBatch(Array.from({ length: 150 }, (_, i) => q(`p${i}`)));
    expect(r.slice(0, 100).every((x) => x !== null)).toBe(true);
    expect(r.slice(100).every((x) => x === null)).toBe(true);
  });
  it("never sends an invalid name or version, and answers null for it", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length)));
    const r = await client(f).queryBatch([q("../etc/passwd"), q("ok", "<script>"), q("fine")]);
    expect(r[0]).toBeNull();
    expect(r[1]).toBeNull();
    expect(r[2]).toEqual({ count: 0, ids: [] });
    expect((f.calls[0]!.body as { queries: unknown[] }).queries).toHaveLength(1);
  });
  it("sends a repeated query once, and caches an answer", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length)));
    const c = client(f);
    await c.queryBatch([q("a"), q("a")]);
    await c.queryBatch([q("a")]);
    expect(f.calls).toHaveLength(1);
    expect((f.calls[0]!.body as { queries: unknown[] }).queries).toHaveLength(1);
  });
  it("does not cache a failure", async () => {
    let fail = true;
    const f = fake((_u, init) => (fail ? new Response("{}", { status: 503 }) : json(answer(JSON.parse(init.body as string).queries.length))));
    const c = client(f);
    expect(await c.queryBatch([q("a")])).toEqual([null]);
    fail = false;
    expect(await c.queryBatch([q("a")])).toEqual([{ count: 0, ids: [] }]);
  });
  it("drops an advisory ID that is not safe for a link, but still counts it", async () => {
    const f = fake((_u, init) => json(answer(JSON.parse(init.body as string).queries.length, { 0: ["GHSA-ok", "../bad", "<x>"] })));
    expect(await client(f).queryBatch([q("a")])).toEqual([{ count: 3, ids: ["GHSA-ok"] }]);
  });
});

describe("OSV client: severity", () => {
  it("reads the severity word and encodes the ID in the path", async () => {
    const f = fake(() => json({ database_specific: { severity: "MODERATE" } }));
    expect(await client(f).getSeverity("GHSA-aaaa-bbbb-cccc")).toBe("medium");
    expect(f.calls[0]!.url).toBe(`${OSV_BASE_URL}/v1/vulns/GHSA-aaaa-bbbb-cccc`);
    expect(f.calls[0]!.init.method ?? "GET").toBe("GET");
  });
  it("gives null when OSV names no severity, and throws a typed error when it does not answer", async () => {
    expect(await client(fake(() => json({}))).getSeverity("CVE-1")).toBeNull();
    expect(await client(fake(() => json({ database_specific: "x" }))).getSeverity("CVE-2")).toBeNull();
    await expect(client(fake(() => new Response("{}", { status: 500 }))).getSeverity("CVE-3")).rejects.toBeInstanceOf(RegistryError);
  });
  it("refuses an invalid ID without a request", async () => {
    const f = fake(() => json({}));
    await expect(client(f).getSeverity("../x")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(f.calls).toHaveLength(0);
  });
});
