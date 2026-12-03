import { describe, expect, it, vi } from "vitest";
import { NOW } from "../../test/fixtures";
import { ownDependenciesReportSchema, type OwnDependenciesReport } from "@/lib/ownDependencies";
import { TtlCache } from "@/lib/ttlCache";
import { createOwnDependenciesService } from "./ownDependenciesService";
import { RegistryError } from "./registryHttp";

// .kiro/specs/own-dependencies, Requirements 1 and 2. Fakes only: nothing here reaches the network.
const URL_IN = "https://github.com/acme/widget";
type File = { status: "ok"; text: string } | { status: "not-found" } | { status: "too-large" } | { status: "unavailable" };

const PKG = JSON.stringify({ dependencies: { "left-pad": "^1.3.0", lodash: "4.17.20" } });
const LOCK = JSON.stringify({
  lockfileVersion: 3,
  packages: { "": { dependencies: { "left-pad": "^1.3.0", lodash: "4.17.20" } }, "node_modules/left-pad": { version: "1.3.0" }, "node_modules/lodash": { version: "4.17.20" } },
});

/** A fake of the four root files, keyed by name. Anything not listed is not found. */
function github(files: Record<string, File>) {
  const asked: string[] = [];
  return {
    asked,
    fetchRootFile: vi.fn(async (_ref: unknown, name: string) => {
      asked.push(name);
      return files[name] ?? { status: "not-found" };
    }),
  };
}
/** deps.dev: the default version per package name, or a status. */
function depsDev(answers: Record<string, string | "not-found" | "unavailable">) {
  return {
    getPackage: vi.fn(async (_system: string, name: string) => {
      const a = answers[name] ?? "not-found";
      if (a === "not-found") return { status: "not-found" as const };
      if (a === "unavailable") throw new RegistryError("deps.dev", "RATE_LIMITED", 429);
      return { status: "ok" as const, value: { versions: [{ versionKey: { version: a }, isDefault: true }] } as never };
    }),
  };
}
/** OSV: a count per "name@version", or null for a failed batch. */
function osv(counts: Record<string, number>, fail = false) {
  return {
    queryBatch: vi.fn(async (queries: { name: string; version: string }[]) =>
      fail ? queries.map(() => null) : queries.map((q) => ({ count: counts[`${q.name}@${q.version}`] ?? 0, ids: [] })),
    ),
  };
}
function setup(o: { files?: Record<string, File>; latest?: Record<string, string | "not-found" | "unavailable">; advisories?: Record<string, number>; osvFail?: boolean } = {}) {
  const gh = github(o.files ?? {});
  const dd = depsDev(o.latest ?? {});
  const ev = osv(o.advisories ?? {}, o.osvFail);
  const log = vi.fn<(m: string) => void>();
  const cache = new TtlCache<OwnDependenciesReport>(600_000, 50);
  const service = createOwnDependenciesService({ github: gh as never, depsDev: dd as never, osv: ev as never, cache, now: () => NOW, log });
  return { service, gh, dd, ev, log, cache };
}
const readyOf = async (s: ReturnType<typeof setup>["service"], url = URL_IN) => {
  const r = await s.getDependencies(url);
  if (!r.ok) throw new Error(`expected a report, got ${r.error.code}`);
  return r.value;
};

describe("the four root files", () => {
  it("asks for the four fixed names, and nothing else", async () => {
    const { service, gh } = setup();
    await readyOf(service);
    expect([...gh.asked].sort()).toEqual(["package-lock.json", "package.json", "pyproject.toml", "requirements.txt"]);
  });
  it("says no manifest when none of the four exists, which is a fact and is cached", async () => {
    const { service, cache } = setup();
    const r = await readyOf(service);
    expect(r.state).toBe("no-manifest");
    expect(r.complete).toBe(true);
    expect(cache.get("acme/widget")).toBeDefined();
  });
  it("says unavailable, and does not cache, when GitHub did not answer for a root file", async () => {
    const { service, cache } = setup({ files: { "package.json": { status: "unavailable" } } });
    const r = await readyOf(service);
    expect(r.state).toBe("unavailable");
    expect(r.complete).toBe(false);
    expect(cache.get("acme/widget")).toBeUndefined();
  });
  it("says unreadable for a file that cannot be parsed", async () => {
    const { service } = setup({ files: { "package.json": { status: "ok", text: "{ not json" } } });
    const r = await readyOf(service);
    expect(r.state).toBe("unreadable");
  });
});

describe("a manifest with a lockfile", () => {
  it("gives the exact installed versions from the lockfile, the latest from deps.dev, and advisories from OSV", async () => {
    const { service, ev } = setup({
      files: { "package.json": { status: "ok", text: PKG }, "package-lock.json": { status: "ok", text: LOCK } },
      latest: { "left-pad": "1.3.0", lodash: "4.17.21" },
      advisories: { "lodash@4.17.20": 4 },
    });
    const r = await readyOf(service);
    expect(r.state).toBe("ready");
    const lp = r.rows.find((x) => x.name === "left-pad");
    const lo = r.rows.find((x) => x.name === "lodash");
    expect(lp).toMatchObject({ status: "current", installed: "1.3.0", latest: "1.3.0" });
    expect(lo).toMatchObject({ status: "behind", installed: "4.17.20", latest: "4.17.21", advisories: { state: "found", count: 4 } });
    expect(r.counts).toMatchObject({ current: 1, behind: 1, withAdvisories: 1 });
    expect(ev.queryBatch).toHaveBeenCalledTimes(1);
    expect(ev.queryBatch.mock.calls[0]![0]).toEqual([
      { ecosystem: "NPM", name: "left-pad", version: "1.3.0" },
      { ecosystem: "NPM", name: "lodash", version: "4.17.20" },
    ]);
  });
  it("without a lockfile a range has no installed version, and OSV is not asked about it", async () => {
    const { service, ev } = setup({ files: { "package.json": { status: "ok", text: PKG } }, latest: { "left-pad": "1.3.0" } });
    const r = await readyOf(service);
    expect(r.rows.find((x) => x.name === "left-pad")).toMatchObject({ status: "range", installed: null });
    expect(ev.queryBatch.mock.calls[0]?.[0]).toEqual([{ ecosystem: "NPM", name: "lodash", version: "4.17.20" }]);
  });
});

describe("failures that must never read as a clean answer", () => {
  it("an OSV failure makes the advisories unknown, is not none, and is not cached", async () => {
    const { service, cache } = setup({ files: { "package.json": { status: "ok", text: PKG }, "package-lock.json": { status: "ok", text: LOCK } }, latest: { "left-pad": "1.3.0", lodash: "4.17.20" }, osvFail: true });
    const r = await readyOf(service);
    expect(r.rows.find((x) => x.name === "lodash")?.advisories.state).toBe("unknown");
    expect(r.complete).toBe(false);
    expect(cache.get("acme/widget")).toBeUndefined();
  });
  it("a registry that is rate limited gives unknown for that package, and the rest of the list still shows", async () => {
    const { service, cache } = setup({ files: { "package.json": { status: "ok", text: PKG }, "package-lock.json": { status: "ok", text: LOCK } }, latest: { "left-pad": "unavailable", lodash: "4.17.20" } });
    const r = await readyOf(service);
    expect(r.rows.find((x) => x.name === "left-pad")?.status).toBe("unknown");
    expect(r.rows.find((x) => x.name === "lodash")?.status).toBe("current");
    expect(r.complete).toBe(false);
    expect(cache.get("acme/widget")).toBeUndefined();
  });
  it("logs only the source, the code and the status, never a body or a token", async () => {
    const { service, log } = setup({ files: { "package.json": { status: "ok", text: PKG }, "package-lock.json": { status: "ok", text: LOCK } }, latest: { "left-pad": "unavailable", lodash: "4.17.20" } });
    await readyOf(service);
    const lines = log.mock.calls.map((c) => String(c[0]));
    expect(lines.length).toBeGreaterThan(0);
    // Every line is "own dependencies: <source> <CODE>[ <status>]" or a root-file note. Nothing else can get in.
    for (const line of lines) expect(line).toMatch(/^own dependencies: (deps\.dev|osv\.dev|github|root file|report) [A-Za-z ._-]+( \d{3}|none)?$/);
    expect(lines.join("\n")).not.toMatch(/authorization|bearer|token|\{/i);
  });
});

describe("privacy and bounds", () => {
  it("a private or local spec is never sent to deps.dev or OSV", async () => {
    const text = JSON.stringify({ dependencies: { mine: "file:../mine", "left-pad": "1.3.0" } });
    const { service, dd, ev } = setup({ files: { "package.json": { status: "ok", text } }, latest: { "left-pad": "1.3.0" } });
    const r = await readyOf(service);
    expect(r.rows.find((x) => x.name === "mine")?.status).toBe("private");
    expect(dd.getPackage.mock.calls.map((c) => c[1])).not.toContain("mine");
    expect(JSON.stringify(ev.queryBatch.mock.calls)).not.toContain("mine");
  });
  it("looks up at most 25 packages, and says how many were skipped", async () => {
    const deps = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, "1.0.0"]));
    const text = JSON.stringify({ dependencies: deps });
    const latest = Object.fromEntries(Object.keys(deps).map((k) => [k, "1.0.0"]));
    const { service, dd } = setup({ files: { "package.json": { status: "ok", text } }, latest });
    const r = await readyOf(service);
    expect(dd.getPackage.mock.calls.length).toBeLessThanOrEqual(25);
    expect(r.rows.length).toBe(25);
    expect(r.skipped).toBe(5);
  });
});

describe("caching and validity", () => {
  it("serves a complete answer from the cache the second time, with no new request", async () => {
    const { service, gh, dd } = setup({ files: { "package.json": { status: "ok", text: PKG }, "package-lock.json": { status: "ok", text: LOCK } }, latest: { "left-pad": "1.3.0", lodash: "4.17.20" } });
    await readyOf(service);
    const before = gh.fetchRootFile.mock.calls.length + dd.getPackage.mock.calls.length;
    await readyOf(service);
    expect(gh.fetchRootFile.mock.calls.length + dd.getPackage.mock.calls.length).toBe(before);
  });
  it("gives an answer that passes the report schema", async () => {
    const { service } = setup({ files: { "package.json": { status: "ok", text: PKG } } });
    expect(ownDependenciesReportSchema.safeParse(await readyOf(service)).success).toBe(true);
  });
  it("rejects a bad URL without a request", async () => {
    const { service, gh } = setup();
    const r = await service.getDependencies("https://example.com/x/y");
    expect(r.ok).toBe(false);
    expect(gh.fetchRootFile).not.toHaveBeenCalled();
  });
});