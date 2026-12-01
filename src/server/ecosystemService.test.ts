import { describe, expect, it, vi } from "vitest";
import { NOW, vitalsFixture } from "../../test/fixtures";
import { EngineError } from "@/lib/errors";
import { ecosystemReportSchema, type EcosystemReport } from "@/lib/ecosystem";
import { err, ok } from "@/lib/result";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { TtlCache } from "@/lib/ttlCache";
import { createDepsDevClient } from "./depsDev";
import { createEcosystemService } from "./ecosystemService";
import type { FetchFn } from "./github";
import { createNpmDownloadsClient } from "./npmDownloads";
import { createUrlRouteHandler } from "./routeHandler";
import type { VitalsService } from "./vitalsService";
// .kiro/specs/ecosystem-record, Requirement 4. A fake fetch only: nothing here reaches the network.
const URL_IN = "https://github.com/acme/widget";
type Reply = () => Response | Promise<Response>;
const json = (body: unknown, code = 200): Reply => () => new Response(JSON.stringify(body), { status: code, headers: { "Content-Type": "application/json" } });
const code = (c: number): Reply => () => new Response("{}", { status: c });
const vk = (system: string, name: string, version = "1.0.0") => ({ versionKey: { system, name, version } });
const NPM_PACKAGE = {
  versions: [
    { versionKey: { version: "0.9.0" }, publishedAt: "2026-01-01T00:00:00Z" },
    { versionKey: { version: "1.0.0" }, publishedAt: "2026-05-01T00:00:00Z", isDefault: true },
  ],
};
/** A routing fake: the first rule whose text the URL contains answers. Records every URL it was asked for. */
function registries(rules: [string, Reply][]) {
  const urls: string[] = [];
  let inFlight = 0;
  let peak = 0;
  const fetch: FetchFn = async (url) => {
    urls.push(url);
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await Promise.resolve();
    await Promise.resolve();
    try {
      const rule = rules.find(([part]) => decodeURIComponent(url).includes(part));
      return rule ? rule[1]() : new Response("{}", { status: 404 });
    } finally {
      inFlight -= 1;
    }
  };
  return { fetch, urls, peak: () => peak, count: (part: string) => urls.filter((u) => decodeURIComponent(u).includes(part)).length };
}
const BASE_RULES: [string, Reply][] = [
  [":packageversions", json({ versions: [vk("NPM", "widget")] })],
  ["/v3/projects/", json({ scorecard: { overallScore: 7, date: "2026-06-01T00:00:00Z", checks: [{ name: "Maintained", score: 10 }] } })],
  ["/versions/1.0.0", json({ publishedAt: "2026-05-01T00:00:00Z", licenses: ["MIT"] })],
  ["/packages/widget", json(NPM_PACKAGE)],
  ["/downloads/point/last-week/widget", json({ downloads: 4200 })],
];
function setup(rules: [string, Reply][] = BASE_RULES, vitals?: VitalsService) {
  const reg = registries(rules);
  const log = vi.fn<(m: string) => void>();
  const getVitals = vi.fn(async (_url: string) => ok(vitalsFixture()));
  const service = createEcosystemService({
    vitals: vitals ?? { getVitals },
    depsDev: createDepsDevClient({ fetch: reg.fetch, cache: new TtlCache(1000, 100) }),
    npm: createNpmDownloadsClient({ fetch: reg.fetch }),
    cache: new TtlCache<EcosystemReport>(600_000, 50),
    now: () => NOW,
    log,
  });
  return { reg, log, getVitals, service };
}
const advisoryRules = (ids: string[]): [string, Reply][] => [
  ["/versions/1.0.0", json({ publishedAt: "2026-05-01T00:00:00Z", licenses: ["MIT"], advisoryKeys: ids.map((id) => ({ id })) })],
  ["/v3/advisories/", json({ title: "Bad thing", cvss3Score: 7.5 })],
  ...BASE_RULES,
];
describe("ecosystemService", () => {
  it("returns a validated record with the Scorecard, the package, and its downloads", async () => {
    const { service } = setup();
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(ecosystemReportSchema.safeParse(result.value).success).toBe(true);
    expect(result.value.complete).toBe(true);
    expect(result.value.scorecard?.overall).toBe(7);
    expect(result.value.packagesMapped).toBe(1);
    expect(result.value.packages).toHaveLength(1);
    expect(result.value.packages[0]).toMatchObject({ name: "widget", latestVersion: "1.0.0", weeklyDownloads: 4200, level: "none-found" });
  });
  it("asks for the canonical repository name from the vital signs, not the one in the URL", async () => {
    const { reg, service } = setup();
    await service.getEcosystem("https://github.com/old-owner/old-name");
    expect(reg.urls.some((u) => decodeURIComponent(u).includes("github.com/acme/widget"))).toBe(true);
    expect(reg.urls.some((u) => decodeURIComponent(u).includes("old-owner"))).toBe(false);
  });
  it("rejects a bad URL before any request", async () => {
    const { reg, getVitals, service } = setup();
    const result = await service.getEcosystem("https://example.com/a/b");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_URL");
    expect(getVitals).not.toHaveBeenCalled();
    expect(reg.urls).toEqual([]);
  });
  it("passes on a vital signs error, such as a missing repository, and asks no registry", async () => {
    const { reg, service } = setup(BASE_RULES, { getVitals: async () => err(new EngineError("REPO_NOT_FOUND")) });
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("REPO_NOT_FOUND");
    expect(reg.urls).toEqual([]);
  });
  it("says 0 packages when deps.dev has no mapping, and still shows the Scorecard", async () => {
    const { service } = setup([[":packageversions", code(404)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.packagesMapped).toBe(0);
    expect(result.ok && result.value.sources).toEqual({ scorecard: "answered", packages: "not-found" });
    expect(result.ok && result.value.packages).toEqual([]);
    expect(result.ok && result.value.complete).toBe(true);
  });
  it("lists at most 3 packages, counts all of them, and ignores systems and names it cannot use", async () => {
    const mapped = [vk("NPM", "a"), vk("NPM", "a", "2.0.0"), vk("PYPI", "b"), vk("CARGO", "c"), vk("NPM", "d"), vk("UNKNOWN", "e"), vk("NPM", "../x")];
    const { reg, service } = setup([[":packageversions", json({ versions: mapped })], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    // Was ["a", "b", "c"], deps.dev's order. Now npm comes before PyPI and Cargo, so "d" is listed and "c" is not.
    expect(result.ok && result.value.packages.map((p) => p.name)).toEqual(["a", "d", "b"]);
    expect(result.ok && result.value.packagesMapped).toBe(4);
    expect(reg.count("/packages/c")).toBe(0);
    expect(reg.count("/packages/e")).toBe(0);
  });
  it("lists the package named like the repository first, ahead of copies that other people published", async () => {
    const mapped = { versions: [vk("NPM", "@someone/widget"), vk("GO", "github.com/Acme/Widget"), vk("GO", "github.com/acme/widget"), vk("NPM", "widget"), vk("NPM", "widget-fork")] };
    const { service } = setup([[":packageversions", json(mapped)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.packages.map((p) => `${p.system}:${p.name}`)).toEqual(["NPM:widget", "NPM:@someone/widget", "GO:github.com/Acme/Widget"]);
    expect(result.ok && result.value.packagesMapped).toBe(4);
  });
  it("asks npm for downloads only for npm packages, and PyPI downloads stay unknown", async () => {
    const { reg, service } = setup([[":packageversions", json({ versions: [vk("PYPI", "widget")] })], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(reg.urls.some((u) => u.includes("api.npmjs.org"))).toBe(false);
    expect(result.ok && result.value.packages[0]?.weeklyDownloads).toBeNull();
    expect(result.ok && result.value.packages[0]?.sources.downloads).toBe("not-applicable");
  });
  it("shows a failed request as unavailable, not as zero, and logs only the source, code and status", async () => {
    const { log, service } = setup([["/v3/advisories/", code(500)], ...advisoryRules(["GHSA-aaaa-bbbb-cccc"])]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.complete).toBe(false);
    expect(result.value.packages[0]?.advisoryCount).toBe(1);
    expect(result.value.packages[0]?.advisories[0]).toMatchObject({ id: "GHSA-aaaa-bbbb-cccc", title: null, severity: null });
    expect(log).toHaveBeenCalledWith("ecosystem: deps.dev UPSTREAM_ERROR 500");
  });
  it("leaves the version, licence and advisories unknown when the version request fails", async () => {
    const { service } = setup([["/versions/1.0.0", code(503)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const p = result.value.packages[0];
    expect(p).toMatchObject({ licenses: null, advisoryCount: null, level: "unknown" });
    expect(result.value.complete).toBe(false);
  });
  it("shows a package deps.dev does not know as not-found, with nothing invented", async () => {
    const { service } = setup([["/packages/widget", code(404)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.packages[0]).toMatchObject({ latestVersion: null, level: "unknown", sources: { package: "not-found", version: "not-found" } });
    expect(result.ok && result.value.complete).toBe(true);
  });
  it("makes no version request when no version is marked as the default", async () => {
    const noDefault = { versions: [{ versionKey: { version: "1.0.0" } }] };
    const { reg, service } = setup([["/packages/widget", json(noDefault)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(reg.count("/versions/")).toBe(0);
    expect(result.ok && result.value.packages[0]).toMatchObject({ latestVersion: null, level: "unknown" });
  });
  it("fetches no more than 8 advisories in total, and 5 for one package", async () => {
    const ids = (p: string) => Array.from({ length: 7 }, (_, i) => `GHSA-${p}-${i}`);
    const rules: [string, Reply][] = [
      [":packageversions", json({ versions: [vk("NPM", "a"), vk("NPM", "b"), vk("NPM", "c")] })],
      ["/packages/a/versions/", json({ licenses: ["MIT"], advisoryKeys: ids("a").map((id) => ({ id })) })],
      ["/packages/b/versions/", json({ licenses: ["MIT"], advisoryKeys: ids("b").map((id) => ({ id })) })],
      ["/packages/c/versions/", json({ licenses: ["MIT"], advisoryKeys: ids("c").map((id) => ({ id })) })],
      ["/v3/advisories/", json({ title: "x" })],
      ["/packages/", json(NPM_PACKAGE)],
      ...BASE_RULES,
    ];
    const { reg, service } = setup(rules);
    const result = await service.getEcosystem(URL_IN);
    expect(reg.count("/v3/advisories/")).toBe(8);
    expect(result.ok && result.value.packages.map((p) => p.advisories.length)).toEqual([5, 3, 0]);
    expect(result.ok && result.value.packages.map((p) => p.advisoryCount)).toEqual([7, 7, 7]);
  });
  it("keeps at most 6 requests in flight", async () => {
    const ids = Array.from({ length: 5 }, (_, i) => `GHSA-x-${i}`);
    const rules: [string, Reply][] = [
      [":packageversions", json({ versions: [vk("NPM", "a"), vk("NPM", "b"), vk("NPM", "c")] })],
      ["/versions/", json({ licenses: ["MIT"], advisoryKeys: ids.map((id) => ({ id })) })],
      ["/v3/advisories/", json({ title: "x" })],
      ["/packages/", json(NPM_PACKAGE)],
      ...BASE_RULES,
    ];
    const { reg, service } = setup(rules);
    await service.getEcosystem(URL_IN);
    expect(reg.peak()).toBeGreaterThan(1);
    expect(reg.peak()).toBeLessThanOrEqual(6);
  });
  it("caches a complete record, so a repeat request makes no registry request", async () => {
    const { reg, getVitals, service } = setup();
    await service.getEcosystem(URL_IN);
    const before = reg.urls.length;
    const again = await service.getEcosystem(URL_IN);
    expect(again.ok).toBe(true);
    expect(reg.urls.length).toBe(before);
    expect(getVitals).toHaveBeenCalledTimes(1);
  });
  it("does not cache a record with an unanswered request, so the next request tries again", async () => {
    const { reg, service } = setup([["/downloads/", code(500)], ...BASE_RULES]);
    const first = await service.getEcosystem(URL_IN);
    expect(first.ok && first.value.complete).toBe(false);
    expect(first.ok && first.value.packages[0]?.weeklyDownloads).toBeNull();
    const before = reg.count("/downloads/");
    await service.getEcosystem(URL_IN);
    expect(reg.count("/downloads/")).toBeGreaterThan(before);
  });
  it("shares one lookup between two callers asking for the same repository at once", async () => {
    const { reg, getVitals, service } = setup();
    const [a, b] = await Promise.all([service.getEcosystem(URL_IN), service.getEcosystem(URL_IN)]);
    expect(a.ok && b.ok).toBe(true);
    expect(getVitals).toHaveBeenCalledTimes(1);
    expect(reg.count(":packageversions")).toBe(1);
  });
  it("rethrows a failure that is not a registry error instead of hiding it", async () => {
    const { service } = setup(BASE_RULES, {
      getVitals: async () => {
        throw new TypeError("a bug");
      },
    });
    await expect(service.getEcosystem(URL_IN)).rejects.toThrow("a bug");
  });
  it("lets a later request succeed after a failed one, because nothing is left pending", async () => {
    let calls = 0;
    const vitals: VitalsService = {
      getVitals: async () => {
        calls += 1;
        if (calls === 1) throw new TypeError("a bug");
        return ok(vitalsFixture());
      },
    };
    const { service } = setup(BASE_RULES, vitals);
    await expect(service.getEcosystem(URL_IN)).rejects.toThrow();
    expect((await service.getEcosystem(URL_IN)).ok).toBe(true);
  });
});
describe("POST /api/report/ecosystem handler", () => {
  const request = (body: string) => new Request("http://localhost/api/report/ecosystem", { method: "POST", body });
  function handler(limit = 20) {
    const { service } = setup();
    return createUrlRouteHandler({
      name: "ecosystem",
      run: (url) => service.getEcosystem(url),
      limiter: new SlidingWindowRateLimiter(limit, 60_000),
      log: () => undefined,
    });
  }
  it("answers 200 with the record and no-store", async () => {
    const res = await handler()(request(JSON.stringify({ url: URL_IN })));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(ecosystemReportSchema.safeParse(await res.json()).success).toBe(true);
  });
  it("answers 400 for a malformed body", async () => {
    expect((await handler()(request("not json"))).status).toBe(400);
  });
  it("answers 429 with Retry-After past its own limit", async () => {
    const h = handler(1);
    await h(request(JSON.stringify({ url: URL_IN })));
    const res = await h(request(JSON.stringify({ url: URL_IN })));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).not.toBeNull();
  });
});
// Findings from the test-reviewer: every kind of registry failure, on every request, is "unavailable" and never a crash.
describe("ecosystemService: failures on each request", () => {
  const FAILURES: [string, Reply, string][] = [
    ["a 429", code(429), "RATE_LIMITED 429"],
    ["a 500", code(500), "UPSTREAM_ERROR 500"],
    ["a malformed body", () => new Response("not json", { status: 200 }), "UPSTREAM_ERROR 200"],
  ];
  const REQUESTS: [string, string][] = [
    ["the project", "/v3/projects/github.com"],
    ["the package list", ":packageversions"],
    ["the package", "/packages/widget"],
    ["the version", "/versions/1.0.0"],
    ["the downloads", "/downloads/"],
  ];
  it.each(REQUESTS.flatMap(([what, part]) => FAILURES.map(([kind, reply, logged]) => [what, part, kind, reply, logged] as const)))(
    "%s failing with %s gives an incomplete record and one safe log line, not an error",
    async (_what, part, _kind, reply, logged) => {
      const { service, log } = setup([[part, reply], ...BASE_RULES]);
      const result = await service.getEcosystem(URL_IN);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.complete).toBe(false);
      expect(ecosystemReportSchema.safeParse(result.value).success).toBe(true);
      expect(log.mock.calls.some(([m]) => m.startsWith("ecosystem: ") && m.endsWith(logged))).toBe(true);
      for (const [m] of log.mock.calls) expect(m).toMatch(/^ecosystem: (deps\.dev|npm) [A-Z_]+( \d{3})?$/);
    },
  );
  it("answers a network error as unavailable too", async () => {
    const reg = registries(BASE_RULES);
    const failing: FetchFn = (url, init) => (url.includes("api.npmjs.org") ? Promise.reject(new TypeError("fetch failed")) : reg.fetch(url, init));
    const log = vi.fn<(m: string) => void>();
    const service = createEcosystemService({
      vitals: { getVitals: async () => ok(vitalsFixture()) },
      depsDev: createDepsDevClient({ fetch: failing }),
      npm: createNpmDownloadsClient({ fetch: failing }),
      cache: new TtlCache<EcosystemReport>(600_000, 5),
      now: () => NOW,
      log,
    });
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.complete).toBe(false);
    expect(result.ok && result.value.packages[0]?.weeklyDownloads).toBeNull();
    expect(log).toHaveBeenCalledWith("ecosystem: npm NETWORK_ERROR");
  });
  it("shows an unanswered package request as unknown, never as 'not found'", async () => {
    const { service } = setup([["/packages/widget", code(500)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.packages[0]?.sources).toMatchObject({ package: "unavailable", version: "unavailable" });
  });
  it("lists the same name in two registries as two packages", async () => {
    const mapped = { versions: [vk("NPM", "widget"), vk("PYPI", "widget")] };
    const { service } = setup([[":packageversions", json(mapped)], ...BASE_RULES]);
    const result = await service.getEcosystem(URL_IN);
    expect(result.ok && result.value.packages.map((p) => p.system)).toEqual(["NPM", "PYPI"]);
  });
});