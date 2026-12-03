import { describe, expect, it, vi } from "vitest";
import { FILES, TREE } from "../../test/codeStudyFixtures";
import { fakeGitHub } from "../../test/fakeGitHub";
import { NOW } from "../../test/fixtures";
import type { CodeStudyReport } from "@/lib/codeStudy";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createCodeStudyService } from "./codeStudyService";
import { createGitHubClient, type FetchFn } from "./github";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;
const URL_OF_REPO = "https://github.com/acme/widget";

function setup(tree: () => Response = () => Response.json({ truncated: false, tree: TREE.map((e) => ({ path: e.path, type: e.type, size: e.size })) })) {
  const gh = fakeGitHub();
  const requests: string[] = [];
  const fetch: FetchFn = async (url, init) => {
    const u = new URL(url);
    if (u.pathname.includes("/git/trees/")) {
      requests.push("tree");
      return tree();
    }
    if (u.pathname.includes("/contents/")) {
      const path = decodeURIComponent(u.pathname.slice(u.pathname.indexOf("/contents/") + "/contents/".length));
      requests.push(`file:${path}`);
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
  return { service, requests };
}

describe("the code study requests (task 32)", () => {
  it("never requests a secret, a lockfile, a binary or a generated file", async () => {
    const { service, requests } = setup();
    await service.getCodeStudy(URL_OF_REPO);
    for (const path of [".env.local", "package-lock.json", "public/logo.png", "dist/cli.js"]) {
      expect(requests).not.toContain(`file:${path}`);
    }
  });

  it("asks for the file list first, then the root package.json", async () => {
    const { service, requests } = setup();
    await service.getCodeStudy(URL_OF_REPO);
    expect(requests[0]).toBe("tree");
    expect(requests[1]).toBe("file:package.json");
  });

  it("attempts a tree answer of HTTP 500 exactly three times", async () => {
    const { service, requests } = setup(() => new Response("{}", { status: 500 }));
    await service.getCodeStudy(URL_OF_REPO);
    expect(requests.filter((r) => r === "tree")).toHaveLength(3);
  });
});