import { describe, expect, it } from "vitest";
import { daysAgo, NOW, repoMeta } from "../../test/fixtures";
import { defaults, fakeGitHub, json, redirect, status, type Kind } from "../../test/fakeGitHub";
import { computeVitalSigns } from "@/lib/vitals";
import { createGitHubClient, GitHubError, type FetchFn } from "./github";

async function failure(promise: Promise<unknown>): Promise<GitHubError> {
  const e = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(e instanceof GitHubError)) throw new Error(`Expected GitHubError, got ${String(e)}`);
  return e;
}

/** GitHub after zeit/next.js became vercel/next.js: every old path answers 301 to /repositories/{id}. */
function renamedGitHub() {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, init });
    const u = new URL(url);
    const old = "/repos/zeit/next.js";
    if (u.pathname.startsWith(old)) {
      return redirect(`https://api.github.com/repositories/70107786${u.pathname.slice(old.length)}${u.search}`)();
    }
    const kind = (u.pathname.split("/")[3] ?? "repo") as Kind;
    return (kind === "repo" ? json(repoMeta({ full_name: "vercel/next.js" })) : defaults[kind])();
  };
  return { fetch, calls };
}

describe("renamed repositories", () => {
  it("follows GitHub's redirects by hand and reports the canonical name", async () => {
    const gh = renamedGitHub();
    const snap = await createGitHubClient({ fetch: gh.fetch, token: "secret-token" }).fetchSnapshot({ owner: "zeit", repo: "next.js" });

    expect(snap.repo.full_name).toBe("vercel/next.js");
    expect(gh.calls.every((c) => c.init.redirect === "manual")).toBe(true);
    const followed = gh.calls.filter((c) => c.url.includes("/repositories/70107786"));
    // Was 6. signal-depth added three optional requests, and each follows the redirect the same way.
    expect(followed).toHaveLength(9);
    expect(followed.every((c) => new Headers(c.init.headers).get("authorization") === "Bearer secret-token")).toBe(true);

    const v = computeVitalSigns({ owner: "zeit", repo: "next.js" }, snap, NOW);
    expect(`${v.owner}/${v.repo}`).toBe("vercel/next.js");
    expect(v.renamedFrom).toBe("zeit/next.js");
  });

  it("resolves a relative Location against the API host", async () => {
    const gh = fakeGitHub({ repo: redirect("/repositories/1") });
    const fetch: FetchFn = async (url, init) =>
      new URL(url).pathname === "/repositories/1" ? json(repoMeta({ full_name: "new/name" }))() : gh.fetch(url, init);
    const snap = await createGitHubClient({ fetch }).fetchSnapshot({ owner: "acme", repo: "widget" });
    expect(snap.repo.full_name).toBe("new/name");
  });

  it("refuses to follow a redirect off api.github.com, so the token never leaves", async () => {
    const seen: string[] = [];
    const fetch: FetchFn = async (url, init) => {
      seen.push(new URL(url).host);
      return fakeGitHub({ repo: redirect("https://evil.example/steal") }).fetch(url, init);
    };
    const e = await failure(createGitHubClient({ fetch, token: "secret-token" }).fetchSnapshot({ owner: "acme", repo: "widget" }));
    expect(e.code).toBe("UPSTREAM_ERROR");
    expect(e.status).toBe(301);
    expect(seen).not.toContain("evil.example");
  });

  it("gives up after 3 redirects", async () => {
    let hops = 0;
    const fetch: FetchFn = async (url, init) => {
      if (new URL(url).pathname.startsWith("/loop") || url.endsWith("/repos/acme/widget")) {
        hops += 1;
        return redirect(`https://api.github.com/loop/${hops}`)();
      }
      return fakeGitHub().fetch(url, init);
    };
    const e = await failure(createGitHubClient({ fetch }).fetchSnapshot({ owner: "acme", repo: "widget" }));
    expect(e.code).toBe("UPSTREAM_ERROR");
    expect(hops).toBe(4);
  });

  it("fails cleanly on a redirect with no Location", async () => {
    const gh = fakeGitHub({ repo: () => new Response(null, { status: 301 }) });
    expect((await failure(createGitHubClient({ fetch: gh.fetch }).fetchSnapshot({ owner: "acme", repo: "widget" }))).code).toBe(
      "UPSTREAM_ERROR",
    );
  });
});

describe("forks", () => {
  it("keeps the parent and source of a fork", async () => {
    const gh = fakeGitHub({
      repo: json(repoMeta({ fork: true, parent: { full_name: "jekyll/jekyll" }, source: { full_name: "jekyll/jekyll" } })),
    });
    const snap = await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot({ owner: "acme", repo: "widget" });
    expect(snap.repo.parent?.full_name).toBe("jekyll/jekyll");
    const v = computeVitalSigns({ owner: "acme", repo: "widget" }, snap, NOW);
    expect(v.forkOf?.parent).toEqual({ fullName: "jekyll/jekyll", url: "https://github.com/jekyll/jekyll" });
  });

  it("rejects a parent name with unsafe characters", async () => {
    const gh = fakeGitHub({ repo: json(repoMeta({ fork: true, parent: { full_name: "a/b?x=<script>" } })) });
    expect((await failure(createGitHubClient({ fetch: gh.fetch }).fetchSnapshot({ owner: "acme", repo: "widget" }))).code).toBe(
      "UPSTREAM_ERROR",
    );
  });
});

describe("open pull requests", () => {
  it("reads open pull requests and maps their errors like the others", async () => {
    const gh = fakeGitHub({ pulls: json([{ created_at: daysAgo(500) }, { created_at: daysAgo(5) }]) });
    expect((await createGitHubClient({ fetch: gh.fetch }).fetchSnapshot({ owner: "acme", repo: "widget" })).pulls).toHaveLength(2);
    const limited = fakeGitHub({ pulls: status(403) });
    expect((await failure(createGitHubClient({ fetch: limited.fetch }).fetchSnapshot({ owner: "acme", repo: "widget" }))).code).toBe(
      "GITHUB_RATE_LIMITED",
    );
  });
});

describe("searchRepositories", () => {
  const vscode = {
    full_name: "microsoft/vscode",
    name: "vscode",
    html_url: "https://github.com/microsoft/vscode",
    stargazers_count: 195_000,
    archived: false,
    fork: false,
    private: false,
    extra: "ignored",
  };

  it("sends the query, asks for stars order when told, and parses the items", async () => {
    const gh = fakeGitHub({ search: json({ total_count: 1, items: [vscode] }) });
    const client = createGitHubClient({ fetch: gh.fetch });
    const items = await client.searchRepositories("zed in:name fork:false", { sortByStars: true });
    const params = Object.fromEntries(new URL(gh.calls[0]!.url).searchParams);
    expect(params).toEqual({ q: "zed in:name fork:false", per_page: "10", sort: "stars", order: "desc" });
    const { extra: _ignored, ...expected } = vscode;
    expect(items).toEqual([expected]);

    await client.searchRepositories("repo:microsoft/vscode");
    expect(new URL(gh.calls[1]!.url).searchParams.has("sort")).toBe(false);
  });

  it("treats GitHub's 422 for a repository that does not exist as no results", async () => {
    const gh = fakeGitHub({ search: () => Response.json({ message: "Validation Failed" }, { status: 422 }) });
    expect(await createGitHubClient({ fetch: gh.fetch }).searchRepositories("repo:nobody/nothing")).toEqual([]);
  });

  it.each([
    ["rate limit", status(403), "GITHUB_RATE_LIMITED"],
    ["server error", status(500), "UPSTREAM_ERROR"],
    ["bad body", json({ items: [{ full_name: "x" }] }), "UPSTREAM_ERROR"],
    ["a result URL off github.com", json({ items: [{ ...vscode, html_url: "https://evil.example/x/y" }] }), "UPSTREAM_ERROR"],
  ] as const)("throws a typed error on a %s", async (_name, reply, code) => {
    const gh = fakeGitHub({ search: reply });
    expect((await failure(createGitHubClient({ fetch: gh.fetch }).searchRepositories("anything"))).code).toBe(code);
  });
});
