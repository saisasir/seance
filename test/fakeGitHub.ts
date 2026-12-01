import type { FetchFn } from "../src/server/github";
import { commitAt, daysAgo, repoMeta } from "./fixtures";

/** "releases", "mergedPulls" (closed pull requests), and "actions" are the optional signal-depth requests. */
/** "openPulls", "pullFiles" and "compare" are the community-fixes requests. */
export type Kind =
  | "repo"
  | "commits"
  | "issues"
  | "pulls"
  | "forks"
  | "readme"
  | "search"
  | "releases"
  | "mergedPulls"
  | "actions"
  | "openPulls"
  | "pullFiles"
  | "compare";
export type Reply = () => Response | Promise<Response>;

export const json = (body: unknown, status = 200) => () =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
export const status = (code: number) => () => new Response("{}", { status: code });
export const delayed = (ms: number, reply: Reply): Reply => () =>
  new Promise((resolve) => setTimeout(() => resolve(reply()), ms));
export const redirect = (location: string, code = 301): Reply => () =>
  new Response(null, { status: code, headers: { Location: location } });

export const defaults: Record<Kind, Reply> = {
  repo: json(repoMeta()),
  commits: json([commitAt(daysAgo(1)), commitAt(daysAgo(2))]),
  issues: json([
    { title: "Bug A", comments: 0 },
    { title: "PR B", comments: 2, pull_request: { url: "pr" } },
    { title: "Bug C", comments: 1 },
  ]),
  pulls: json([{ created_at: daysAgo(30) }]),
  forks: json([
    { full_name: "old/fork", pushed_at: daysAgo(400) },
    { full_name: "new/fork", pushed_at: daysAgo(3) },
  ]),
  readme: () => new Response("# Hello", { status: 200 }),
  search: json({ items: [] }),
  // The optional requests default to "nothing there": no release, no merged pull request, no CI runs.
  // These defaults change no status, so tests written before signal-depth keep their meaning.
  releases: () => Response.json({ message: "Not Found" }, { status: 404 }),
  mergedPulls: json([]),
  actions: json({ total_count: 0, workflow_runs: [] }),
  // Community fixes default to "nothing there": no open pull requests, and forks identical to upstream.
  openPulls: json([]),
  pullFiles: json([]),
  compare: json({ status: "identical", ahead_by: 0, total_commits: 0, commits: [], files: [] }),
};

/** Which endpoint a URL is for: /repos/{o}/{r}/{kind}, /repos/{o}/{r}, or /search/repositories. */
export function kindOf(url: string): Kind {
  const u = new URL(url);
  const parts = u.pathname.split("/");
  if (parts[1] === "search") return "search";
  const kind = parts[4] ?? "repo";
  if (kind === "pulls" && parts[6] === "files") return "pullFiles";
  if (kind === "pulls" && u.searchParams.get("state") === "closed") return "mergedPulls";
  if (kind === "pulls" && u.searchParams.get("sort") === "updated") return "openPulls";
  return kind as Kind;
}

/** A fake api.github.com. Records every call, including its init, and never touches the network. */
export function fakeGitHub(overrides: Partial<Record<Kind, Reply>> = {}) {
  const calls: { url: string; headers: Headers; init: RequestInit }[] = [];
  const fetch: FetchFn = async (url, init) => {
    calls.push({ url, headers: new Headers(init.headers), init });
    const kind = kindOf(url);
    return (overrides[kind] ?? defaults[kind])();
  };
  return { fetch, calls };
}
