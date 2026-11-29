import { describe, expect, it } from "vitest";
import { commitAt, daysAgo, repoMeta } from "../../test/fixtures";
import { createGitHubClient, GitHubError, type FetchFn } from "./github";

type Kind = "repo" | "commits" | "issues" | "forks" | "readme";
type Reply = () => Response | Promise<Response>;

const json = (body: unknown, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const status = (code: number) => () => new Response("{}", { status: code });
const delayed = (ms: number, reply: Reply): Reply => () =>
  new Promise((resolve) => setTimeout(() => resolve(reply()), ms));

const defaults: Record<Kind, Reply> = {
  repo: json(repoMeta()),
  commits: json([commitAt(daysAgo(1)), commitAt(daysAgo(2))]),
  issues: json([
    { title: "Bug A", comments: 0 },
    { title: "PR B", comments: 2, pull_request: { url: "pr" } },
    { title: "Bug C", comments: 1 },
  ]),
  forks: json([
    { full_name: "old/fork", pushed_at: daysAgo(400) },
    { full_name: "new/fork", pushed_at: daysAgo(3) },
  ]),
  readme: () => new Response("# Hello", { status: 200 }),
};

function fakeGitHub(overrides: Partial<Record<Kind, Reply>> = {}) {
  const calls: { url: string; headers: Headers }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, headers: new Headers(init.headers) });
    const kind = (new URL(url).pathname.split("/")[4] ?? "repo") as Kind;
    return (overrides[kind] ?? defaults[kind])();
  };
  return { fetch, calls };
}

const ref = { owner: "acme", repo: "widget" };

async function failure(promise: Promise<unknown>): Promise<GitHubError> {
  const e = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(e instanceof GitHubError)) throw new Error(`Expected GitHubError, got ${String(e)}`);
  return e;
}

describe("fetchSnapshot: success", () => {
  it("requests all five endpoints and shapes the snapshot", async () => {
    const gh = fakeGitHub();
    const snap = await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref);

    expect(gh.calls.map((c) => new URL(c.url).pathname).sort()).toEqual([
      "/repos/acme/widget",
      "/repos/acme/widget/commits",
      "/repos/acme/widget/forks",
      "/repos/acme/widget/issues",
      "/repos/acme/widget/readme",
    ]);
    expect(snap.commits).toHaveLength(2);
    expect(snap.issues).toEqual([
      { title: "Bug A", comments: 0 },
      { title: "Bug C", comments: 1 },
    ]);
    expect(snap.forks.map((f) => f.pushed_at)).toEqual([daysAgo(3), daysAgo(400)]);
    expect(snap.readme).toEqual({ text: "# Hello", truncated: false });
  });

  it("uses the documented query parameters and raw README accept header", async () => {
    const gh = fakeGitHub();
    await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref);
    const find = (kind: string) => gh.calls.find((c) => new URL(c.url).pathname.endsWith(kind));

    expect(new URL(find("/commits")!.url).searchParams.get("per_page")).toBe("100");
    expect(Object.fromEntries(new URL(find("/issues")!.url).searchParams)).toEqual({
      state: "all",
      sort: "created",
      direction: "desc",
      per_page: "100",
    });
    expect(find("/readme")!.headers.get("accept")).toBe("application/vnd.github.raw+json");
  });

  it("sends the token only when one is configured", async () => {
    const withToken = fakeGitHub();
    await createGitHubClient({ fetch: withToken.fetch, token: "secret-token" }).fetchSnapshot(ref);
    expect(withToken.calls.every((c) => c.headers.get("authorization") === "Bearer secret-token")).toBe(true);

    const without = fakeGitHub();
    await createGitHubClient({ fetch: without.fetch }).fetchSnapshot(ref);
    expect(without.calls.every((c) => !c.headers.has("authorization"))).toBe(true);
  });

  it("truncates the README to 6000 characters", async () => {
    const gh = fakeGitHub({ readme: () => new Response("x".repeat(9000)) });
    const snap = await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref);
    expect(snap.readme?.text).toHaveLength(6000);
    expect(snap.readme?.truncated).toBe(true);
  });

  it("treats a missing README, an empty repo, and disabled issues as empty data", async () => {
    const gh = fakeGitHub({ readme: status(404), commits: status(409), issues: status(410) });
    const snap = await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref);
    expect(snap.readme).toBeNull();
    expect(snap.commits).toEqual([]);
    expect(snap.issues).toEqual([]);
  });
});

describe("fetchSnapshot: typed errors", () => {
  it.each<[string, Partial<Record<Kind, Reply>>, string, number | null]>([
    ["metadata 404", { repo: status(404) }, "REPO_NOT_FOUND", 404],
    ["metadata 403", { repo: status(403) }, "GITHUB_RATE_LIMITED", 403],
    ["commits 429", { commits: status(429) }, "GITHUB_RATE_LIMITED", 429],
    ["forks 500", { forks: status(500) }, "UPSTREAM_ERROR", 500],
    ["commits 404", { commits: status(404) }, "UPSTREAM_ERROR", 404],
    ["metadata with the wrong shape", { repo: json({ stargazers_count: "lots" }) }, "UPSTREAM_ERROR", 200],
    ["a fork name that is not a safe URL path", { forks: json([{ full_name: "a/b?x=1#y", pushed_at: daysAgo(1) }]) }, "UPSTREAM_ERROR", 200],
    ["a fork name that is a dot segment", { forks: json([{ full_name: "../repo", pushed_at: daysAgo(1) }]) }, "UPSTREAM_ERROR", 200],
    ["issues body is not JSON", { issues: () => new Response("<html>") }, "UPSTREAM_ERROR", 200],
  ])("%s -> %s", async (_name, overrides, code, httpStatus) => {
    const e = await failure(createGitHubClient({ fetch: fakeGitHub(overrides).fetch }).fetchSnapshot(ref));
    expect(e.code).toBe(code);
    expect(e.status).toBe(httpStatus);
  });

  it("maps a thrown fetch to NETWORK_ERROR", async () => {
    const fetch: FetchFn = async () => {
      throw new TypeError("fetch failed");
    };
    const e = await failure(createGitHubClient({ fetch }).fetchSnapshot(ref));
    expect(e.code).toBe("NETWORK_ERROR");
    expect(e.status).toBeNull();
  });

  it("maps a timeout to NETWORK_ERROR", async () => {
    const fetch: FetchFn = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const e = await failure(createGitHubClient({ fetch, timeoutMs: 10 }).fetchSnapshot(ref));
    expect(e.code).toBe("NETWORK_ERROR");
  });

  it("reports the metadata error first, even when another request fails sooner", async () => {
    const gh = fakeGitHub({ repo: delayed(20, status(404)), commits: status(403), readme: status(500) });
    const e = await failure(createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref));
    expect(e.code).toBe("REPO_NOT_FOUND");
  });

  it("orders non-metadata failures as commits, issues, forks, README", async () => {
    const gh = fakeGitHub({ readme: status(403), forks: delayed(10, status(500)) });
    const e = await failure(createGitHubClient({ fetch: gh.fetch }).fetchSnapshot(ref));
    expect(e.code).toBe("UPSTREAM_ERROR");
    expect(e.status).toBe(500);
  });

  it("never puts the token in the error", async () => {
    const gh = fakeGitHub({ repo: status(500) });
    const e = await failure(createGitHubClient({ fetch: gh.fetch, token: "secret-token" }).fetchSnapshot(ref));
    expect(`${e.message} ${String(e.cause)}`).not.toContain("secret-token");
  });
});
