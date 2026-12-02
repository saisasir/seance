import { describe, expect, it, vi } from "vitest";
import { daysAgo } from "../../test/fixtures";
import { fakeGitHub, json, kindOf, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { createGitHubClient } from "./github";

// .kiro/specs/alternatives-comparison, Requirement 2.
const ref = { owner: "new", repo: "thing" };
const repoBody = {
  full_name: "new/thing",
  stargazers_count: 9000,
  forks_count: 300,
  open_issues_count: 40,
  archived: false,
  license: { spdx_id: "MIT", name: "MIT License", key: "mit", url: "https://example.invalid/never-read" },
  language: "TypeScript",
  pushed_at: daysAgo(20),
  description: "Not read",
};
const releaseBody = { tag_name: "v2.1.0", published_at: daysAgo(60), body: "Not read" };

const run = (overrides: Partial<Record<Kind, Reply>> = {}) => {
  const gh = fakeGitHub(overrides);
  const log = vi.fn<(m: string) => void>();
  const client = createGitHubClient({ fetch: gh.fetch, log, retryDelayMs: 0, token: "ghp_should_never_be_logged" });
  return { gh, log, fetch: () => client.fetchAlternative(ref) };
};

describe("fetchAlternative", () => {
  it("makes exactly two requests, the repository and its latest release, and keeps only the fields it uses", async () => {
    const { gh, fetch } = run({ repo: json(repoBody), releases: json(releaseBody) });
    const raw = await fetch();
    expect(gh.calls.map((c) => new URL(c.url).pathname)).toEqual(["/repos/new/thing", "/repos/new/thing/releases/latest"]);
    expect(raw.repo).toEqual({
      full_name: "new/thing",
      stargazers_count: 9000,
      forks_count: 300,
      open_issues_count: 40,
      archived: false,
      license: { spdx_id: "MIT", name: "MIT License" },
      language: "TypeScript",
      pushed_at: daysAgo(20),
    });
    expect(raw.release).toEqual({ kind: "ok", value: { published_at: daysAgo(60), tag_name: "v2.1.0" } });
  });

  it("encodes the owner and name in the path and sends only to the fixed host", async () => {
    const gh = fakeGitHub({ repo: json(repoBody), releases: json(releaseBody) });
    const client = createGitHubClient({ fetch: gh.fetch, log: () => {}, retryDelayMs: 0 });
    await client.fetchAlternative({ owner: "a b", repo: "c?d" });
    for (const c of gh.calls) {
      expect(new URL(c.url).origin).toBe("https://api.github.com");
      expect(c.url).toContain("/repos/a%20b/c%3Fd");
    }
  });

  it("reads a 404 on the release request as no release, a fact", async () => {
    const { fetch } = run({ repo: json(repoBody), releases: status(404) });
    expect((await fetch()).release).toEqual({ kind: "none" });
  });

  it("gives unavailable for the release, and keeps the repository, when the release request fails", async () => {
    for (const reply of [status(500), status(403), status(429), json({ tag_name: 5 }), () => Promise.reject(new TypeError("offline")) as never]) {
      const { fetch, log } = run({ repo: json(repoBody), releases: reply });
      const raw = await fetch();
      expect(raw.repo).not.toBeNull();
      expect(raw.release).toEqual({ kind: "unavailable" });
      expect(log).toHaveBeenCalled();
    }
  });

  it("gives a null repository, skips the release request and logs one safe line when the repository fails", async () => {
    for (const reply of [status(404), status(500), status(403), json({ nope: true }), json([])]) {
      const { gh, fetch, log } = run({ repo: reply, releases: json(releaseBody) });
      const raw = await fetch();
      expect(raw.repo).toBeNull();
      expect(raw.release).toEqual({ kind: "unavailable" });
      expect(gh.calls.filter((c) => kindOf(c.url) === "releases")).toHaveLength(0);
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]?.[0])).not.toContain("ghp_");
    }
  });

  it("never makes a third request, whatever the answers", async () => {
    const { gh, fetch } = run({ repo: json(repoBody), releases: json(releaseBody) });
    await fetch();
    expect(gh.calls.length).toBeLessThanOrEqual(2);
  });
});
