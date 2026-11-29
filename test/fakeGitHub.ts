import type { FetchFn } from "../src/server/github";
import { commitAt, daysAgo, repoMeta } from "./fixtures";

export type Kind = "repo" | "commits" | "issues" | "pulls" | "forks" | "readme" | "search";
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
};

/** Which endpoint a URL is for: /repos/{o}/{r}/{kind}, /repos/{o}/{r}, or /search/repositories. */
export function kindOf(url: string): Kind {
  const parts = new URL(url).pathname.split("/");
  if (parts[1] === "search") return "search";
  return (parts[4] ?? "repo") as Kind;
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
