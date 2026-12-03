import { describe, expect, it, vi } from "vitest";
import { FILES, TREE } from "../../test/codeStudyFixtures";
import { fakeGitHub } from "../../test/fakeGitHub";
import { NOW } from "../../test/fixtures";

import type { CodeStudyReport } from "@/lib/codeStudy";
import { TtlCache } from "@/lib/ttlCache";
import type { VitalSigns } from "@/lib/schemas";
import { createCodeStudyService } from "./codeStudyService";
import { createGitHubClient, type FetchFn } from "./github";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;

/**
 * A fake api.github.com for the code study. It records every tree and file request, and never touches the network.
 * Requests for the repository itself (the vital signs) go to the shared fake.
 */
function setup(options: { tree?: () => Response; file?: (path: string) => Response | null } = {}) {
  const gh = fakeGitHub();
  const requests: string[] = [];
  const fetch: FetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.pathname.includes("/git/trees/")) {
      requests.push("tree");
      if (options.tree) return options.tree();
      return Response.json({ truncated: false, tree: TREE.map((e) => ({ path: e.path, type: e.type, size: e.size })) });
    }
    if (u.pathname.includes("/contents/")) {
      const path = decodeURIComponent(u.pathname.slice(u.pathname.indexOf("/contents/") + "/contents/".length));
      requests.push(`file:${path}`);
      const custom = options.file?.(path);
      if (custom) return custom;
      const text = FILES[path];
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
    now: () => NOW,
    log,
  });
  const count = (prefix: string) => requests.filter((r) => r.startsWith(prefix)).length;
  return { service, requests, count, log };
}

const URL_OF_REPO = "https://github.com/acme/widget";

describe("code study service", () => {
  it("reads the file list once and at most 12 files, then reports what it read", async () => {
    const { service, count } = setup();
    const result = await service.getCodeStudy(URL_OF_REPO);
    if (!result.ok) throw new Error("expected a report");
    expect(count("tree")).toBe(1);
    expect(count("file:")).toBeLessThanOrEqual(12);
    expect(count("file:")).toBe(6);
    expect(result.value.coverage).toMatchObject({ read: 6, discovered: 11, selected: 6 });
    expect(result.value.complete).toBe(true);
  });

  it("answers a repeat request from the cache, without GitHub calls", async () => {
    const { service, requests } = setup();
    await service.getCodeStudy(URL_OF_REPO);
    const after = requests.length;
    await service.getCodeStudy(URL_OF_REPO);
    expect(requests.length).toBe(after);
  });

  it("says the file list is unavailable, and asks again next time instead of caching it", async () => {
    const { service, count } = setup({ tree: () => new Response("{}", { status: 500 }) });
    const first = await service.getCodeStudy(URL_OF_REPO);
    if (!first.ok) throw new Error("expected a report");
    expect(first.value.status).toBe("unavailable");
    expect(first.value.complete).toBe(false);
    const treesAfterFirst = count("tree");
    await service.getCodeStudy(URL_OF_REPO);
    expect(count("tree")).toBeGreaterThan(treesAfterFirst);
  });

  it("marks a file GitHub did not answer for, and does not cache the incomplete study", async () => {
    const { service, count } = setup({ file: (path) => (path === "src/lib/util.ts" ? new Response("{}", { status: 500 }) : null) });
    const first = await service.getCodeStudy(URL_OF_REPO);
    if (!first.ok) throw new Error("expected a report");
    expect(first.value.complete).toBe(false);
    expect(first.value.notRead).toContainEqual({ path: "src/lib/util.ts", kind: "selected file", why: "GitHub did not answer" });
    const filesAfterFirst = count("file:");
    await service.getCodeStudy(URL_OF_REPO);
    expect(count("file:")).toBeGreaterThan(filesAfterFirst);
  });

  it("cuts a file longer than 40 KB and marks it partly read", async () => {
    const big = "a".repeat(50_000);
    const { service } = setup({ file: (path) => (path === "src/index.ts" ? new Response(big, { status: 200 }) : null) });
    const result = await service.getCodeStudy(URL_OF_REPO);
    if (!result.ok) throw new Error("expected a report");
    const file = result.value.files.find((f) => f.path === "src/index.ts");
    expect(file).toMatchObject({ state: "partial", bytes: 40 * 1024 });
    expect(result.value.coverage.partial).toBe(1);
  });

  it("counts a tree path that tries to leave the repository as invalid, and never requests it", async () => {
    const { service, requests } = setup({
      tree: () => Response.json({ truncated: false, tree: [...TREE.map((e) => ({ path: e.path, type: e.type, size: e.size })), { path: "../secret.txt", type: "blob", size: 5 }] }),
    });
    const result = await service.getCodeStudy(URL_OF_REPO);
    if (!result.ok) throw new Error("expected a report");
    expect(result.value.coverage.invalidPaths).toBe(1);
    expect(requests.some((r) => r.includes("secret.txt"))).toBe(false);
  });

  it("never puts a token from a file into the report", async () => {
    const token = `ghp_${"b".repeat(36)}`;
    const { service } = setup({
      file: (path) => (path === "src/index.ts" ? new Response(`export const deploy = "${token}";\n`, { status: 200 }) : null),
    });
    const result = await service.getCodeStudy(URL_OF_REPO);
    if (!result.ok) throw new Error("expected a report");
    expect(JSON.stringify(result.value)).not.toContain(token);
  });
});
