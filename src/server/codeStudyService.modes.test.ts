import { describe, expect, it, vi } from "vitest";
import { MONOREPO_FILES, MONOREPO_TREE } from "../../test/codeStudyFixtures";
import { fakeGitHub } from "../../test/fakeGitHub";
import { NOW } from "../../test/fixtures";

import { codeDeepRequestSchema, type CodeStudyReport, type ReadOutcome } from "@/lib/codeStudy";
import { MODE_LIMITS, type StudyMode } from "@/lib/codeStudyPaths";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { ok } from "@/lib/result";
import type { RawTreeEntry } from "@/lib/codeStudyPaths";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createCodeStudyService } from "./codeStudyService";
import { createGitHubClient, type FetchFn } from "./github";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;
const REPO = "https://github.com/acme/widget";

/** A fake api.github.com for the code study with any file list and file texts. It records every tree and file request. */
function setup(options: {
  tree?: readonly RawTreeEntry[];
  files?: Record<string, string>;
  treeResponse?: () => Response;
  clock?: () => number;
  withFileCache?: boolean;
}) {
  const gh = fakeGitHub();
  const requests: string[] = [];
  const treeEntries = options.tree ?? MONOREPO_TREE;
  const files = options.files ?? MONOREPO_FILES;
  const fetch: FetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.pathname.includes("/git/trees/")) {
      requests.push("tree");
      return options.treeResponse ? options.treeResponse() : Response.json({ truncated: false, tree: treeEntries.map((e) => ({ path: e.path, type: e.type, size: e.size })) });
    }
    if (u.pathname.includes("/contents/")) {
      const path = decodeURIComponent(u.pathname.slice(u.pathname.indexOf("/contents/") + "/contents/".length));
      requests.push(`file:${path}`);
      const text = files[path];
      return text === undefined ? new Response("{}", { status: 404 }) : new Response(text, { status: 200 });
    }
    return gh.fetch(url, init);
  };
  const log = vi.fn<(message: string) => void>();
  const github = createGitHubClient({ fetch, log, retryDelayMs: 0 });
  const vitals = createVitalsService({ github, cache: new TtlCache<VitalSigns>(TEN_MINUTES, 50, () => NOW.getTime()), now: () => NOW, log });
  const service = createCodeStudyService({
    vitals,
    github,
    cache: new TtlCache<CodeStudyReport>(TEN_MINUTES, 50, () => NOW.getTime()),
    ...(options.withFileCache ? { fileCache: new TtlCache<ReadOutcome>(TEN_MINUTES, 200, () => NOW.getTime()) } : {}),
    ...(options.clock ? { clock: options.clock } : {}),
    now: () => NOW,
    log,
  });
  const count = (prefix: string) => requests.filter((r) => r.startsWith(prefix)).length;
  const study = async (mode?: StudyMode) => {
    const result = await service.getCodeStudy(REPO, mode);
    if (!result.ok) throw new Error("expected a report");
    return result.value;
  };
  return { service, requests, count, study, log };
}

describe("code study modes", () => {
  it("makes one file-list call and never more file reads than the mode allows", async () => {
    for (const mode of ["standard", "deep", "extensive"] as const) {
      const { study, count } = setup({});
      const report = await study(mode);
      expect(report.mode).toBe(mode);
      expect(count("tree")).toBe(1);
      expect(count("file:")).toBeLessThanOrEqual(MODE_LIMITS[mode].maxFiles);
    }
  });

  it("counts the root and workspace manifests inside the file limit", async () => {
    const { study, count } = setup({});
    const report = await study("standard");
    expect(count("file:")).toBe(12);
    expect(count("file:packages/core/package.json")).toBe(1);
    expect(count("file:package.json")).toBe(1);
    expect(report.packages.filter((p) => p.manifestRead).length).toBe(4);
  });

  it("reads more in Deep mode, and does not use the Standard answer for a Deep request", async () => {
    const { study, count } = setup({});
    const standard = await study("standard");
    const treesAfterStandard = count("tree");
    const deep = await study("deep");
    expect(count("tree")).toBeGreaterThan(treesAfterStandard);
    expect(deep.coverage.read).toBeGreaterThan(standard.coverage.read);
    expect(deep.files.some((f) => f.tier === "data")).toBe(true);
  });

  it("reads only the files a Standard study had not read when Deep follows it, because file text is kept", async () => {
    const { study, count } = setup({ withFileCache: true });
    await study("standard");
    const afterStandard = count("file:");
    const deep = await study("deep");
    expect(count("file:") - afterStandard).toBe(deep.files.length - 12);
    expect(count("file:") - afterStandard).toBe(3);
  });

  it("serves a repeat of the same mode from the cache without any GitHub call", async () => {
    const { study, requests } = setup({});
    await study("deep");
    const after = requests.length;
    await study("deep");
    expect(requests.length).toBe(after);
  });
});

describe("the byte budget", () => {
  const entries = Array.from({ length: 40 }, (_, i) => `src/e${i}.ts`);
  const tree: RawTreeEntry[] = [{ path: "package.json", type: "blob", size: 900 }, ...entries.map((path, i) => ({ path, type: "blob", size: 100 + i }))];
  const big = "a".repeat(50_000);
  const files: Record<string, string> = {
    "package.json": JSON.stringify({ name: "many", exports: Object.fromEntries(entries.map((p, i) => [`./e${i}`, `./${p}`])) }),
    ...Object.fromEntries(entries.map((p) => [p, big])),
  };

  it("stops starting reads when they could pass the budget, and names the files it did not read", async () => {
    const { study, count } = setup({ tree, files });
    const report = await study("deep");
    expect(report.coverage.bytesRead).toBeLessThanOrEqual(MODE_LIMITS.deep.byteBudget);
    expect(report.coverage.skippedByBudget).toBeGreaterThan(0);
    expect(count("file:")).toBeLessThan(MODE_LIMITS.deep.maxFiles);
    expect(report.notRead.some((n) => n.why === "not read: byte budget reached")).toBe(true);
    // The study is still the same every time, so it is kept.
    expect(report.complete).toBe(true);
  });

  it("marks every file cut at 40 KB as partly read", async () => {
    const { study } = setup({ tree, files });
    const report = await study("deep");
    const entriesRead = report.files.filter((f) => f.path.startsWith("src/"));
    expect(entriesRead.length).toBeGreaterThan(0);
    for (const f of entriesRead) expect(f).toMatchObject({ state: "partial", bytes: 40 * 1024 });
  });
});

describe("the time limit", () => {
  it("skips reads after the limit, says so, marks the study incomplete and asks again next time", async () => {
    let t = 0;
    const { study, count } = setup({ clock: () => (t += 10_000) });
    const first = await study("standard");
    expect(first.coverage.skippedByTime).toBeGreaterThan(0);
    expect(first.complete).toBe(false);
    expect(first.notRead.some((n) => n.why === "not read: time limit reached")).toBe(true);
    const treesAfterFirst = count("tree");
    await study("standard");
    expect(count("tree")).toBeGreaterThan(treesAfterFirst);
  });
});

describe("an oversized file list", () => {
  it("is refused without being parsed, and no file is read", async () => {
    const { study, count } = setup({ treeResponse: () => new Response("x".repeat(4 * 1024 * 1024 + 10)) });
    const report = await study("standard");
    expect(report.status).toBe("unavailable");
    expect(report.notes.join(" ")).toContain("larger than Séance reads");
    expect(count("file:")).toBe(0);
  });
});

describe("the deep route", () => {
  const handler = (run = vi.fn(async () => ok({ done: true }))) => ({
    run,
    post: createUrlRouteHandler({
      name: "code-deep",
      schema: codeDeepRequestSchema,
      run,
      limiter: new SlidingWindowRateLimiter(100, 60_000),
      log: () => {},
    }),
  });
  const call = (post: (r: Request) => Promise<Response>, body: unknown) =>
    post(new Request("http://localhost/api/report/code/deep", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));

  it("passes the mode to the study", async () => {
    const { run, post } = handler();
    const res = await call(post, { url: REPO, mode: "extensive" });
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalledWith(REPO, { url: REPO, mode: "extensive" });
  });

  it("refuses a missing mode, the Standard mode and a wrong type before any study starts", async () => {
    const { run, post } = handler();
    for (const body of [{ url: REPO }, { url: REPO, mode: "standard" }, { url: REPO, mode: 3 }, { mode: "deep" }]) {
      const res = await call(post, body);
      expect(res.status).toBe(400);
    }
    expect(run).not.toHaveBeenCalled();
  });
});
