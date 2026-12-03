import { describe, expect, it, vi } from "vitest";
import { createGitHubClient, type FetchFn } from "./github";

const ref = { owner: "acme", repo: "widget" };
const client = (fetch: FetchFn) => createGitHubClient({ fetch, log: () => {}, retryDelayMs: 0 });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const TREE = { truncated: false, tree: [{ path: "README.md", type: "blob", size: 3 }] };
const brokenStream = () => new ReadableStream({ pull(c) { c.error(new Error("boom")); } });

describe("fetchTree failures (task 31)", () => {
  it("returns the entries of a valid tree", async () => {
    expect(await client(async () => json(TREE)).fetchTree(ref, "main")).toEqual({ status: "ok", entries: TREE.tree, truncated: false });
  });

  it.each([404, 403, 429])("returns unavailable for HTTP %i", async (status) => {
    expect(await client(async () => new Response("{}", { status })).fetchTree(ref, "main")).toEqual({ status: "unavailable" });
  });

  it("returns unavailable for a body that is not JSON", async () => {
    expect(await client(async () => new Response("{not json", { status: 200 })).fetchTree(ref, "main")).toEqual({ status: "unavailable" });
  });

  it("returns unavailable for a body of the wrong shape", async () => {
    expect(await client(async () => json({ truncated: "yes", tree: "x" })).fetchTree(ref, "main")).toEqual({ status: "unavailable" });
  });

  it("returns unavailable when the network fails", async () => {
    expect(await client(async () => { throw new TypeError("fetch failed"); }).fetchTree(ref, "main")).toEqual({ status: "unavailable" });
  });

  it("returns too-large when the declared length is over 4 MB", async () => {
    const declared = new Response("{}", { status: 200, headers: { "content-length": String(4 * 1024 * 1024 + 1) } });
    expect(await client(async () => declared).fetchTree(ref, "main")).toEqual({ status: "too-large" });
  });

  it("returns too-large for a streamed body over 4 MB", async () => {
    const big = "x".repeat(4 * 1024 * 1024 + 10);
    expect(await client(async () => new Response(big, { status: 200 })).fetchTree(ref, "main")).toEqual({ status: "too-large" });
  });

  it("returns unavailable when the stream fails part way", async () => {
    expect(await client(async () => new Response(brokenStream(), { status: 200 })).fetchTree(ref, "main")).toEqual({ status: "unavailable" });
  });
});

describe("fetchRepoFile failures (task 31)", () => {
  it("returns the text of a file", async () => {
    expect(await client(async () => new Response("# hi", { status: 200 })).fetchRepoFile(ref, "main", "README.md")).toEqual({
      status: "ok",
      text: "# hi",
      truncated: false,
      bytes: 4,
    });
  });

  it("returns not-found for HTTP 404", async () => {
    expect(await client(async () => new Response("{}", { status: 404 })).fetchRepoFile(ref, "main", "a.ts")).toEqual({ status: "not-found" });
  });

  it("returns unavailable for HTTP 429", async () => {
    expect(await client(async () => new Response("{}", { status: 429 })).fetchRepoFile(ref, "main", "a.ts")).toEqual({ status: "unavailable" });
  });

  it("returns unavailable when the network fails", async () => {
    expect(await client(async () => { throw new TypeError("fetch failed"); }).fetchRepoFile(ref, "main", "a.ts")).toEqual({ status: "unavailable" });
  });

  it("returns unavailable when the stream fails part way", async () => {
    expect(await client(async () => new Response(brokenStream(), { status: 200 })).fetchRepoFile(ref, "main", "a.ts")).toEqual({ status: "unavailable" });
  });

  it("refuses an unsafe path without sending a request", async () => {
    const fetch = vi.fn(async () => new Response("x", { status: 200 }));
    expect(await client(fetch).fetchRepoFile(ref, "main", "../secret")).toEqual({ status: "unavailable" });
    expect(fetch).not.toHaveBeenCalled();
  });
});