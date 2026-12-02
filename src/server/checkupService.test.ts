import { describe, expect, it, vi } from "vitest";
import type { CheckupEvent, CheckupRow } from "@/lib/checkup";
import { EngineError } from "@/lib/errors";
import { err, ok } from "@/lib/result";
import type { VitalSigns } from "@/lib/schemas";
import { createCheckupService, type CheckupInput } from "./checkupService";
import { createDepsDevClient } from "./depsDev";
import { createGitHubClient, type FetchFn } from "./github";
import { createNpmDownloadsClient } from "./npmDownloads";
import { createOsvClient } from "./osv";

// .kiro/specs/dependency-checkup, Requirement 6. The real clients run over a scripted fake fetch: nothing reaches the network.
const NOW = Date.parse("2026-12-02T20:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

type Pkg = {
  latest?: string;
  published?: number;
  deprecated?: boolean;
  repo?: string | null;
  /** deps.dev answers 404 */
  unknown?: boolean;
  /** deps.dev verified the link to the source repository. Default false: a link the publisher declared. */
  verified?: boolean;
  /** OSV advisory IDs by version */
  vulns?: Record<string, string[]>;
  maintained?: number;
};
type World = Record<string, Pkg>;

type FetchOptions = { osvDown?: boolean; depsDown?: boolean; npmDown?: boolean; depsStatus?: number; osvStatus?: number; osvTimeout?: boolean };
function makeFetch(world: World, options: FetchOptions = {}) {
  const urls: string[] = [];
  const bodies: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetch: FetchFn = async (url, init) => {
    urls.push(url);
    if (typeof init.body === "string") bodies.push(init.body);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 1));
    try {
      const u = new URL(url);
      if (u.host === "api.osv.dev" && u.pathname === "/v1/querybatch") {
        if (options.osvTimeout) throw new DOMException("The operation timed out.", "TimeoutError");
        if (options.osvStatus) return new Response("{}", { status: options.osvStatus });
        if (options.osvDown) return new Response("{}", { status: 500 });
        const { queries } = JSON.parse(init.body as string) as { queries: { package: { name: string }; version: string }[] };
        return json({ results: queries.map((q) => { const ids = world[q.package.name]?.vulns?.[q.version]; return ids ? { vulns: ids.map((id) => ({ id })) } : {}; }) });
      }
      if (u.host === "api.osv.dev" && u.pathname.startsWith("/v1/vulns/")) return json({ database_specific: { severity: "HIGH" } });
      if (u.host === "api.npmjs.org") return options.npmDown ? new Response("{}", { status: 503 }) : json({ downloads: 1234 });
      if (u.host === "api.deps.dev") {
        if (options.depsStatus) return new Response("{}", { status: options.depsStatus });
        if (options.depsDown) return new Response("{}", { status: 500 });
        const project = /^\/v3\/projects\/github\.com%2F([^%]+)%2F([^/:]+)$/.exec(u.pathname + (u.search ?? ""));
        if (project) return json({ scorecard: { checks: [{ name: "Maintained", score: world[project[2] as string]?.maintained ?? 8 }] } });
        const pkgMatch = /^\/v3\/systems\/(NPM|PYPI)\/packages\/([^/]+)(?:\/versions\/([^/]+))?$/.exec(u.pathname);
        if (pkgMatch) {
          const name = decodeURIComponent(pkgMatch[2] as string);
          const p = world[name];
          if (!p || p.unknown) return new Response("{}", { status: 404 });
          const latest = p.latest ?? "2.0.0";
          if (pkgMatch[3] !== undefined) {
            return json(p.repo === null ? {} : { relatedProjects: [{ projectKey: { id: `github.com/acme/${p.repo ?? name}` }, relationType: "SOURCE_REPO", relationProvenance: p.verified === true ? "VERIFIED_METADATA_USER" : "UNVERIFIED_METADATA" }] });
          }
          return json({
            versions: [
              { versionKey: { version: "1.0.0" }, publishedAt: daysAgo(900), isDeprecated: p.deprecated === true },
              { versionKey: { version: latest }, publishedAt: daysAgo(p.published ?? 20), isDefault: true },
            ],
          });
        }
      }
      return new Response("{}", { status: 404 });
    } finally {
      inFlight -= 1;
    }
  };
  return { fetch, urls, bodies, maxInFlight: () => maxInFlight };
}

const vitalsOf = (o: Partial<Pick<VitalSigns, "status" | "archived" | "activeForkCount" | "distinctContributors12m">> = {}) =>
  ({ status: "alive", archived: false, activeForkCount: 0, distinctContributors12m: 5, ...o }) as unknown as VitalSigns;

function build(world: World, o: { fetchOptions?: FetchOptions; vitals?: (url: string) => VitalSigns | null; adoptFork?: boolean; now?: () => number; deadlineMs?: number; repoFiles?: Record<string, string> } = {}) {
  const f = makeFetch(world, o.fetchOptions);
  const getVitals = vi.fn(async (url: string) => {
    const v = o.vitals ? o.vitals(url) : vitalsOf();
    return v ? ok(v) : err(new EngineError("REPO_NOT_FOUND"));
  });
  const getCommunity = vi.fn(async () => ok({ complete: true, recommendation: { kind: o.adoptFork ? "adopt-fork" : "none" } } as never));
  const gh = createGitHubClient({
    fetch: async (url, init) => {
      f.urls.push(url);
      const name = url.split("/contents/")[1];
      const text = name === undefined ? undefined : o.repoFiles?.[name];
      void init;
      return text === undefined ? new Response("{}", { status: 404 }) : new Response(text, { status: 200 });
    },
    log: () => {},
    retryDelayMs: 0,
  });
  const service = createCheckupService({
    depsDev: createDepsDevClient({ fetch: f.fetch, retryDelayMs: 0 }),
    osv: createOsvClient({ fetch: f.fetch, retryDelayMs: 0, log: () => {} }),
    npm: createNpmDownloadsClient({ fetch: f.fetch, retryDelayMs: 0 }),
    github: gh,
    vitals: { getVitals },
    community: { getCommunity },
    now: o.now ?? (() => NOW),
    log: () => {},
    ...(o.deadlineMs !== undefined && { deadlineMs: o.deadlineMs }),
  });
  return { service, f, getVitals, getCommunity };
}

async function run(service: ReturnType<typeof build>["service"], input: CheckupInput, signal = new AbortController().signal): Promise<CheckupEvent[]> {
  const out: CheckupEvent[] = [];
  for await (const e of service.scan(input, signal)) out.push(e);
  return out;
}
const manifest = (deps: Record<string, string>, includeDev = false): CheckupInput => ({ kind: "manifest", text: JSON.stringify({ dependencies: deps }), filename: "package.json", includeDev });
/** The final row of each package: a `deep` row replaces the `package` row. */
function finalRows(events: CheckupEvent[]): Map<string, CheckupRow> {
  const m = new Map<string, CheckupRow>();
  for (const e of events) if (e.type === "package" || e.type === "deep") m.set(e.row.name, e.row);
  return m;
}
const done = (events: CheckupEvent[]) => events.find((e): e is Extract<CheckupEvent, { type: "done" }> => e.type === "done")!;

describe("scan: the stream", () => {
  it("sends start, a row per package, then done, and classifies from registry and OSV facts", async () => {
    const { service } = build({
      fresh: { published: 20, repo: null },
      dep: { deprecated: true },
      vuln: { vulns: { "1.0.0": ["GHSA-aaaa-bbbb-cccc"] }, repo: null },
      ghost: { unknown: true },
    });
    const events = await run(service, manifest({ fresh: "^2.0.0", dep: "1.0.0", vuln: "1.0.0", ghost: "^1.0.0" }));
    expect(events[0]).toMatchObject({ type: "start", total: 4, skipped: 0, format: "package.json" });
    expect(events.at(-1)?.type).toBe("done");
    const rows = finalRows(events);
    expect(rows.get("fresh")).toMatchObject({ class: "Healthy", recommendation: "Keep", installed: null });
    expect(rows.get("fresh")?.reasons).toContain("Installed version unknown, checked the latest version.");
    expect(rows.get("dep")).toMatchObject({ class: "Critical", recommendation: "Upgrade" });
    expect(rows.get("vuln")).toMatchObject({ class: "Critical", recommendation: "Upgrade", advisoryIds: ["GHSA-aaaa-bbbb-cccc"] }); // The fake OSV gives severity HIGH.
    expect(rows.get("ghost")).toMatchObject({ class: "Unknown", recommendation: null });
  });
  it("advisories unknown (OSV down) is Unknown, never Healthy, and says so", async () => {
    const { service } = build({ fresh: { repo: null } }, { fetchOptions: { osvDown: true } });
    const row = finalRows(await run(service, manifest({ fresh: "^2.0.0" }))).get("fresh")!;
    expect(row.class).toBe("Unknown");
    expect(row.reasons.join(" ")).toContain("are unknown: the OSV request failed");
  });
  it("deps.dev down gives Unknown rows and the scan still finishes", async () => {
    const { service } = build({ fresh: {} }, { fetchOptions: { depsDown: true } });
    const events = await run(service, manifest({ fresh: "^2.0.0" }));
    expect(finalRows(events).get("fresh")?.class).toBe("Unknown");
    expect(events.at(-1)?.type).toBe("done");
  });
  it("P5: a private or local package never appears in any request", async () => {
    const { service, f } = build({ fine: { repo: null } });
    const events = await run(service, manifest({ fine: "^1.0.0", "secret-internal": "file:../x", "corp-lib": "git+https://corp.example/lib.git", wsp: "workspace:*" }));
    const rows = finalRows(events);
    expect(rows.get("secret-internal")).toMatchObject({ class: "Unknown", recommendation: null, privateOrLocal: true });
    const everything = [...f.urls, ...f.bodies].join("\n");
    for (const name of ["secret-internal", "corp-lib", "wsp", "corp.example"]) expect(everything).not.toContain(name);
    expect(everything).toContain("fine");
  });
  it("keeps 150 packages and reports the rest as skipped", async () => {
    const deps = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`p${i}`, "^1.0.0"]));
    const world: World = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`p${i}`, { repo: null }]));
    const events = await run(build(world).service, manifest(deps));
    expect(events[0]).toMatchObject({ type: "start", total: 150, skipped: 10 });
    expect(events.filter((e) => e.type === "package")).toHaveLength(150);
  });
  it("runs at most 6 requests at once", async () => {
    const deps = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, "^1.0.0"]));
    const world: World = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, { repo: null }]));
    const b = build(world);
    await run(b.service, manifest(deps));
    expect(b.f.maxInFlight()).toBeLessThanOrEqual(6);
  });
  it("stops when the client disconnects", async () => {
    const deps = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, "^1.0.0"]));
    const world: World = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, { repo: null }]));
    const ctl = new AbortController();
    const b = build(world);
    const out: CheckupEvent[] = [];
    for await (const e of b.service.scan(manifest(deps), ctl.signal)) {
      out.push(e);
      if (e.type === "package") ctl.abort();
    }
    expect(out.filter((e) => e.type === "package").length).toBeLessThanOrEqual(25);
    expect(out.some((e) => e.type === "done")).toBe(false);
  });
  it("stops starting work after the deadline and says how many packages were not checked", async () => {
    let t = NOW;
    const deps = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, "^1.0.0"]));
    const world: World = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}`, { repo: null }]));
    const b = build(world, { now: () => (t += 20_000), deadlineMs: 45_000 });
    const events = await run(b.service, manifest(deps));
    const d = done(events);
    expect(d.timedOut).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === "package").length + d.timedOut).toBe(60);
  });
  it("a bad manifest ends the stream with an error code", async () => {
    const b = build({});
    expect(await run(b.service, { kind: "manifest", text: "{ nope", filename: "package.json", includeDev: false })).toEqual([{ type: "error", code: "UNREADABLE" }]);
    expect(await run(b.service, { kind: "manifest", text: "x".repeat(300_000), includeDev: false })).toEqual([{ type: "error", code: "TOO_LARGE" }]);
    expect(await run(b.service, { kind: "manifest", text: "{}", filename: "package.json", includeDev: false })).toEqual([{ type: "error", code: "NO_PACKAGES" }]);
  });
  it("a share link re-runs the names and exact versions", async () => {
    const b = build({ a: { repo: null, latest: "1.2.3" } });
    const events = await run(b.service, { kind: "packages", packages: [{ ecosystem: "NPM", name: "a", version: "1.2.3" }, { ecosystem: "NPM", name: "../bad", version: null }] });
    expect(events[0]).toMatchObject({ type: "start", total: 1, format: "share link" });
    expect(finalRows(events).get("a")?.installed).toBe("1.2.3");
  });
});

describe("scan: deep checks", () => {
  const many = (n: number, over: Pkg = {}) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { repo: `r${i}`, ...over } as Pkg]));
  const depsOf = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, "^1.0.0"]));
  it("deep-checks at most 10 packages, riskiest first, and labels the rest not deep-checked", async () => {
    const world: World = { ...many(14), p13: { repo: "r13", vulns: { "2.0.0": ["GHSA-aaaa-bbbb-cccc"] } } };
    const b = build(world);
    const events = await run(b.service, manifest(depsOf(14)));
    expect(b.getVitals).toHaveBeenCalledTimes(10);
    const rows = [...finalRows(events).values()];
    expect(rows.filter((r) => r.deepLabel === "deep-checked")).toHaveLength(10);
    expect(rows.filter((r) => r.deepLabel === "not deep-checked")).toHaveLength(4);
    expect(done(events)).toMatchObject({ deepChecked: 10, notDeepChecked: 4 });
    expect(finalRows(events).get("p13")?.deepLabel).toBe("deep-checked"); // The one with an advisory is riskiest.
  });
  it("only uses the repository deps.dev lists, never a guess", async () => {
    const b = build({ a: { repo: "real" }, b: { repo: null } });
    await run(b.service, manifest({ a: "^1.0.0", b: "^1.0.0" }));
    expect(b.getVitals.mock.calls.map((c) => c[0])).toEqual(["https://github.com/acme/real"]);
  });
  it("stays inside the GitHub budget and says when it was reached", async () => {
    const b = build(many(10), { vitals: () => vitalsOf({ status: "dead", activeForkCount: 2 }), adoptFork: true });
    const events = await run(b.service, manifest(depsOf(10)));
    // 10 deep checks cost 90, and each fork check 11, so 3 fit in a budget of 130.
    expect(b.getCommunity).toHaveBeenCalledTimes(3);
    expect(done(events).budgetReached).toBe(true);
    const rows = [...finalRows(events).values()];
    expect(rows.filter((r) => r.recommendation === "Adopt Fork")).toHaveLength(3);
    expect(rows.filter((r) => r.recommendation === "Migrate")).toHaveLength(7);
  });
  it("a dead repository with no fork is Migrate, and an archived one is Critical", async () => {
    const b = build({ a: { repo: "a" }, b: { repo: "b" } }, { vitals: (url) => (url.endsWith("/a") ? vitalsOf({ status: "dead" }) : vitalsOf({ archived: true })) });
    const rows = finalRows(await run(b.service, manifest({ a: "^1.0.0", b: "^1.0.0" })));
    expect(rows.get("a")).toMatchObject({ class: "Critical", recommendation: "Migrate" });
    expect(rows.get("b")).toMatchObject({ class: "Critical" });
  });
  it("a failed deep check is labelled, and the fast classification stays", async () => {
    const b = build({ a: { repo: "a" } }, { vitals: () => null });
    const row = finalRows(await run(b.service, manifest({ a: "^1.0.0" }))).get("a")!;
    expect(row.deepLabel).toBe("deep check failed");
    expect(row.class).toBe("Healthy");
  });
  it("a complete repository is Finished-Stable, even with an old release", async () => {
    const b = build({ a: { repo: "a", verified: true, published: 2000 } }, { vitals: () => vitalsOf({ status: "complete" }) });
    expect(finalRows(await run(b.service, manifest({ a: "^1.0.0" }))).get("a")).toMatchObject({ class: "Finished-Stable", recommendation: "Keep" });
  });
  it("a complete repository that deps.dev did not verify is not Finished-Stable, and the row says why", async () => {
    const b = build({ a: { repo: "a", published: 2000 } }, { vitals: () => vitalsOf({ status: "complete" }) });
    const row = finalRows(await run(b.service, manifest({ a: "^1.0.0" }))).get("a");
    expect(row?.class).not.toBe("Finished-Stable");
    expect(row?.reasons.join(" ")).toContain("did not verify it");
  });
});

describe("scan: a GitHub repository", () => {
  const repo = { kind: "github", url: "https://github.com/acme/app", includeDev: false } as const;
  it("reads only the four root files, and scans what it finds", async () => {
    const b = build({ a: { repo: null } }, { repoFiles: { "package.json": JSON.stringify({ dependencies: { a: "^1.0.0" } }) } });
    const events = await run(b.service, repo);
    const fileUrls = b.f.urls.filter((u) => u.includes("api.github.com"));
    expect(fileUrls.map((u) => u.split("/contents/")[1])).toEqual(["package.json", "package-lock.json", "requirements.txt", "pyproject.toml"]);
    expect(fileUrls.every((u) => u.startsWith("https://api.github.com/repos/acme/app/contents/"))).toBe(true);
    expect(finalRows(events).has("a")).toBe(true);
  });
  it("uses the lockfile for installed versions, and reads npm and Python files together", async () => {
    const b = build({ a: { repo: null, latest: "1.4.2" }, flask: { repo: null } }, {
      repoFiles: {
        "package.json": JSON.stringify({ dependencies: { a: "^1.0.0" } }),
        "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "": { dependencies: { a: "^1.0.0" } }, "node_modules/a": { version: "1.4.2" } } }),
        "requirements.txt": "flask==2.0.1\n",
      },
    });
    const rows = finalRows(await run(b.service, repo));
    expect(rows.get("a")?.installed).toBe("1.4.2");
    expect(rows.get("flask")).toMatchObject({ ecosystem: "PYPI", installed: "2.0.1" });
  });
  it("says so when the repository has no manifest, or GitHub does not answer", async () => {
    expect(await run(build({}).service, repo)).toEqual([{ type: "error", code: "NO_MANIFEST" }]);
    expect(await run(build({}).service, { kind: "github", url: "https://example.com/x/y", includeDev: false })).toEqual([{ type: "error", code: "INVALID_URL" }]);
  });
});

describe("scan: every outside source can fail on its own, and the scan still finishes", () => {
  const finishes = (events: CheckupEvent[]) => expect(events.at(-1)?.type).toBe("done");
  it("npm downloads failing leaves the downloads unknown and does not change the class or end the scan", async () => {
    const ok = build({ fresh: { repo: null } });
    const down = build({ fresh: { repo: null } }, { fetchOptions: { npmDown: true } });
    const a = finalRows(await run(ok.service, manifest({ fresh: "^2.0.0" }))).get("fresh")!;
    const eventsDown = await run(down.service, manifest({ fresh: "^2.0.0" }));
    const b = finalRows(eventsDown).get("fresh")!;
    expect(a.weeklyDownloads).toBe(1234);
    expect(b.weeklyDownloads).toBeNull();
    expect(b.class).toBe(a.class);
    finishes(eventsDown);
  });
  it("a deps.dev 429 that lasts gives Unknown with no recommendation, and the scan finishes", async () => {
    const b = build({ fresh: {} }, { fetchOptions: { depsStatus: 429 } });
    const events = await run(b.service, manifest({ fresh: "^2.0.0" }));
    expect(finalRows(events).get("fresh")).toMatchObject({ class: "Unknown", recommendation: null });
    finishes(events);
  });
  it("a package deps.dev does not know (404) is Unknown with no recommendation", async () => {
    const b = build({ ghost: { unknown: true } });
    const events = await run(b.service, manifest({ ghost: "^1.0.0" }));
    expect(finalRows(events).get("ghost")).toMatchObject({ class: "Unknown", recommendation: null });
    finishes(events);
  });
  it("an OSV 429 that lasts makes the advisories unknown, so the package is Unknown and says so", async () => {
    const b = build({ fresh: { repo: null } }, { fetchOptions: { osvStatus: 429 } });
    const events = await run(b.service, manifest({ fresh: "^2.0.0" }));
    const row = finalRows(events).get("fresh")!;
    expect(row.class).toBe("Unknown");
    expect(row.reasons.join(" ")).toContain("are unknown: the OSV request failed");
    finishes(events);
  });
  it("an OSV timeout makes the advisories unknown, never none", async () => {
    const b = build({ fresh: { repo: null } }, { fetchOptions: { osvTimeout: true } });
    const events = await run(b.service, manifest({ fresh: "^2.0.0" }));
    const row = finalRows(events).get("fresh")!;
    expect(row.class).toBe("Unknown");
    expect(row.reasons.join(" ")).not.toContain("No advisories found");
    finishes(events);
  });
});