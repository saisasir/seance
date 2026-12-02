import { describe, expect, it, vi } from "vitest";
import { createGitHubClient, MAX_ROOT_FILE_BYTES, type FetchFn, type RootFileName } from "./github";

// .kiro/specs/dependency-checkup, Requirement 6.3. A fake fetch only.
const ref = { owner: "acme", repo: "widget" };
function client(reply: (url: string) => Response | Promise<Response>, log = vi.fn()) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, init });
    return reply(url);
  };
  return { gh: createGitHubClient({ fetch, token: "test-token", log, retryDelayMs: 0 }), calls, log };
}

describe("fetchRootFile", () => {
  it("reads one root file as raw text from the contents API", async () => {
    const c = client(() => new Response('{"dependencies":{}}', { status: 200 }));
    expect(await c.gh.fetchRootFile(ref, "package.json")).toEqual({ status: "ok", text: '{"dependencies":{}}' });
    expect(c.calls).toHaveLength(1);
    expect(c.calls[0]!.url).toBe("https://api.github.com/repos/acme/widget/contents/package.json");
    expect(new Headers(c.calls[0]!.init.headers).get("accept")).toBe("application/vnd.github.raw+json");
  });
  it("asks for each of the four names, and for nothing else", async () => {
    const c = client(() => new Response("x"));
    for (const n of ["package.json", "package-lock.json", "requirements.txt", "pyproject.toml"] as const) await c.gh.fetchRootFile(ref, n);
    expect(c.calls.map((x) => x.url.split("/contents/")[1])).toEqual(["package.json", "package-lock.json", "requirements.txt", "pyproject.toml"]);
    for (const bad of ["../.env", "src/package.json", "README.md", "package.json/../x", ""]) {
      expect(await c.gh.fetchRootFile(ref, bad as RootFileName)).toEqual({ status: "unavailable" });
    }
    expect(c.calls).toHaveLength(4);
  });
  it("a missing file is not-found", async () => {
    expect(await client(() => new Response("{}", { status: 404 })).gh.fetchRootFile(ref, "package.json")).toEqual({ status: "not-found" });
  });
  it("a file over 200 KB is too-large, by header or by counting bytes", async () => {
    const declared = client(() => new Response("x", { status: 200, headers: { "content-length": String(MAX_ROOT_FILE_BYTES + 1) } }));
    expect(await declared.gh.fetchRootFile(ref, "package.json")).toEqual({ status: "too-large" });
    const streamed = client(() => new Response("a".repeat(MAX_ROOT_FILE_BYTES + 10), { status: 200 }));
    expect(await streamed.gh.fetchRootFile(ref, "package-lock.json")).toEqual({ status: "too-large" });
  });
  it("a rate limit, a server error and a network error are unavailable, with one safe log line", async () => {
    for (const reply of [() => new Response("secret body", { status: 403 }), () => new Response("secret body", { status: 502 }), () => Promise.reject(new TypeError("boom"))]) {
      const c = client(reply);
      expect(await c.gh.fetchRootFile(ref, "requirements.txt")).toEqual({ status: "unavailable" });
      expect(c.log).toHaveBeenCalledTimes(1);
      expect(String(c.log.mock.calls[0]![0])).toMatch(/^github: root file unavailable code=\w+ status=(\d+|none)$/);
      expect(JSON.stringify(c.log.mock.calls)).not.toContain("secret body");
    }
  });
});
