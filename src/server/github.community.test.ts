import { describe, expect, it, vi } from "vitest";
import { daysAgo } from "../../test/fixtures";
import { fakeGitHub, json, kindOf, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { createGitHubClient } from "./github";

// .kiro/specs/community-fixes, Requirement 1.

const ref = { owner: "acme", repo: "widget" };
const FORKS = ["carol/widget", "dan/widget"];

const openPull = (number: number, overrides: Record<string, unknown> = {}) => ({
  number,
  title: `Pull ${number}`,
  user: { login: `dev${number}`, type: "User" },
  draft: false,
  created_at: daysAgo(100),
  updated_at: daysAgo(number),
  ...overrides,
});

const compareBody = {
  status: "diverged",
  ahead_by: 2,
  total_commits: 2,
  commits: [
    { sha: "abc1234", author: { login: "carol", type: "User" }, commit: { message: "Fix crash", author: { name: "carol", date: daysAgo(30) } } },
    { sha: "abc1235", author: null, commit: { message: "Add test", author: { name: "carol", date: daysAgo(20) } } },
  ],
  files: [{ filename: "lib/a.js", additions: 3, deletions: 1, patch: "@@ secret-looking patch text @@" }],
};

const run = (overrides: Partial<Record<Kind, Reply>> = {}, forks = FORKS, defaultBranch = "main") => {
  const gh = fakeGitHub(overrides);
  const log = vi.fn<(m: string) => void>();
  const client = createGitHubClient({ fetch: gh.fetch, log, retryDelayMs: 0 });
  return { gh, log, fetch: () => client.fetchCommunity(ref, { defaultBranch, forks }) };
};

const callsOf = (gh: ReturnType<typeof fakeGitHub>, kind: Kind) => gh.calls.filter((c) => kindOf(c.url) === kind);

describe("fetchCommunity requests", () => {
  it("asks for recently updated open pull requests, then files for the candidates, and compares each fork", async () => {
    const { gh, fetch } = run({
      openPulls: json([openPull(1), openPull(2, { draft: true }), openPull(3, { user: { login: "renovate[bot]", type: "Bot" } })]),
      pullFiles: json([{ filename: "src/a.ts", additions: 1, deletions: 0 }]),
      compare: json(compareBody),
    });
    const raw = await fetch();

    const list = new URL(callsOf(gh, "openPulls")[0]!.url);
    expect(list.pathname).toBe("/repos/acme/widget/pulls");
    expect(Object.fromEntries(list.searchParams)).toEqual({ state: "open", sort: "updated", direction: "desc", per_page: "30" });

    // The draft and the bot pull request are not candidates, so their files are never asked for.
    expect(callsOf(gh, "pullFiles").map((c) => new URL(c.url).pathname)).toEqual(["/repos/acme/widget/pulls/1/files"]);
    expect(new URL(callsOf(gh, "pullFiles")[0]!.url).searchParams.get("per_page")).toBe("100");

    const compares = callsOf(gh, "compare").map((c) => new URL(c.url));
    expect(compares.map((u) => u.pathname)).toEqual([
      "/repos/acme/widget/compare/acme:main...carol:main",
      "/repos/acme/widget/compare/acme:main...dan:main",
    ]);
    expect(compares[0]!.searchParams.get("per_page")).toBe("20");

    expect(raw.pulls?.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(raw.pullFiles).toEqual([{ number: 1, files: [{ filename: "src/a.ts", additions: 1, deletions: 0 }] }]);
    expect(raw.forks[0]).toMatchObject({ fullName: "carol/widget", result: { kind: "ok" } });
  });

  it("strips patches and unknown fields from compares", async () => {
    const { fetch } = run({ compare: json(compareBody) });
    const raw = await fetch();
    const result = raw.forks[0]!.result;
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.compare.files?.[0]).toEqual({ filename: "lib/a.js", additions: 3, deletions: 1 });
  });

  it("encodes the branch name in the compare path", async () => {
    const { gh, fetch } = run({}, ["carol/widget"], "release/1.x");
    await fetch();
    expect(callsOf(gh, "compare")[0]!.url).toContain("/compare/acme:release%2F1.x...carol:release%2F1.x?");
  });

  it("makes at most 11 calls: 1 list, 5 file lists, 5 compares", async () => {
    const { gh, fetch } = run(
      { openPulls: json(Array.from({ length: 30 }, (_, i) => openPull(i + 1))) },
      ["a/w", "b/w", "c/w", "d/w", "e/w", "f/w", "g/w"],
    );
    const raw = await fetch();
    expect(gh.calls).toHaveLength(11);
    expect(callsOf(gh, "pullFiles")).toHaveLength(5);
    expect(callsOf(gh, "compare")).toHaveLength(5);
    expect(raw.forks).toHaveLength(5);
  });
});

describe("fetchCommunity failures never reject and never guess", () => {
  it("treats a 404 pull request list as disabled: an empty list, not unavailable", async () => {
    const { fetch, log } = run({ openPulls: status(404) });
    const raw = await fetch();
    expect(raw.pulls).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["rate limited", status(403), "GITHUB_RATE_LIMITED", "403"],
    ["server error", status(500), "UPSTREAM_ERROR", "500"],
    ["malformed body", json([{ number: "one" }]), "UPSTREAM_ERROR", "200"],
    ["network error", () => Promise.reject(new TypeError("fetch failed")), "NETWORK_ERROR", "none"],
  ] as const)("marks the pull request list unavailable on %s, and still compares forks", async (_name, reply, code, httpStatus) => {
    const { gh, fetch, log } = run({ openPulls: reply });
    const raw = await fetch();
    expect(raw.pulls).toBeNull();
    expect(raw.pullFiles).toEqual([]);
    expect(callsOf(gh, "compare")).toHaveLength(2);
    expect(log).toHaveBeenCalledWith(`github: community pulls unavailable code=${code} status=${httpStatus}`);
  });

  it("marks one pull request's files unavailable without touching the others", async () => {
    let n = 0;
    const { fetch } = run({
      openPulls: json([openPull(1), openPull(2)]),
      // A 500 is retried twice, so the first pull request must fail three times to be given up on. The two requests run
      // side by side, so its calls are 0, 2 and 3; call 1 is the second pull request.
      pullFiles: () => ([0, 2, 3].includes(n++) ? status(500)() : json([{ filename: "a.py", additions: 1, deletions: 1 }])()),
    });
    const raw = await fetch();
    expect(raw.pullFiles.filter((p) => p.files === null)).toHaveLength(1);
    expect(raw.pullFiles.filter((p) => p.files !== null)).toHaveLength(1);
  });

  it.each([404, 422])("reports a %s compare as a missing branch", async (code) => {
    const { fetch, log } = run({ compare: status(code) });
    const raw = await fetch();
    expect(raw.forks.map((f) => f.result)).toEqual([{ kind: "branch-missing" }, { kind: "branch-missing" }]);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["rate limited", status(429)],
    ["malformed body", json({ ahead_by: "lots" })],
    ["network error", () => Promise.reject(new TypeError("fetch failed"))],
  ] as const)("reports a compare as unavailable on %s", async (_name, reply) => {
    const { fetch, log } = run({ compare: reply });
    const raw = await fetch();
    expect(raw.forks.map((f) => f.result)).toEqual([{ kind: "unavailable" }, { kind: "unavailable" }]);
    expect(log).toHaveBeenCalledTimes(2);
    for (const [line] of log.mock.calls) expect(line).toMatch(/^github: community compare unavailable code=\w+ status=\w+$/);
  });

  it("treats any error thrown by fetch as a network error, so the section still answers", async () => {
    const gh = fakeGitHub();
    const client = createGitHubClient({
      fetch: async (url, init) => {
        if (kindOf(url) === "openPulls") throw new RangeError("a bug");
        return gh.fetch(url, init);
      },
      log: () => {},
    });
    // fetch() throwing is a network error by definition, so the RangeError becomes NETWORK_ERROR, not a crash.
    const raw = await client.fetchCommunity(ref, { defaultBranch: "main", forks: [] });
    expect(raw.pulls).toBeNull();
  });
});
