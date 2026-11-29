import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { daysAgo, repoMeta } from "../../test/fixtures";
import { delayed, fakeGitHub, json, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { createGitHubClient, GitHubError, type FetchFn } from "./github";

const ref = { owner: "acme", repo: "widget" };
const OPTIONAL: Kind[] = ["releases", "mergedPulls", "actions"];
const SIGNAL_FOR: Record<string, string> = { releases: "release", mergedPulls: "mergedPulls", actions: "ci" };

const run = (overrides: Partial<Record<Kind, Reply>> = {}, opts: { token?: string; timeoutMs?: number } = {}) => {
  const gh = fakeGitHub(overrides);
  const log = vi.fn<(m: string) => void>();
  const client = createGitHubClient({ fetch: gh.fetch, log, ...opts });
  return { gh, log, snap: () => client.fetchSnapshot(ref) };
};

const runOf = (conclusion: string | null, days: number, branch = "main") => ({
  status: "completed",
  conclusion,
  head_branch: branch,
  created_at: daysAgo(days),
});

describe("the three optional requests", () => {
  it("asks for the latest release, recent closed pull requests, and CI runs on the default branch", async () => {
    const { gh, snap } = run({ repo: json(repoMeta({ default_branch: "trunk" })) });
    await snap();
    const find = (kind: Kind) => gh.calls.find((c) => fakeKind(c.url) === kind);

    expect(new URL(find("releases")!.url).pathname).toBe("/repos/acme/widget/releases/latest");
    expect(Object.fromEntries(new URL(find("mergedPulls")!.url).searchParams)).toEqual({
      state: "closed",
      sort: "updated",
      direction: "desc",
      per_page: "30",
    });
    const ci = new URL(find("actions")!.url);
    expect(ci.pathname).toBe("/repos/acme/widget/actions/runs");
    expect(Object.fromEntries(ci.searchParams)).toEqual({ branch: "trunk", status: "completed", per_page: "5" });
  });

  it("sends the CI request only after the repository answered, because it needs the default branch", async () => {
    const order: string[] = [];
    const gh = fakeGitHub({ repo: delayed(20, json(repoMeta())) });
    const fetch: FetchFn = async (url, init) => {
      order.push(fakeKind(url));
      const res = await gh.fetch(url, init);
      if (fakeKind(url) === "repo") order.push("repo answered");
      return res;
    };
    await createGitHubClient({ fetch, log: () => {} }).fetchSnapshot(ref);
    expect(order.indexOf("actions")).toBeGreaterThan(order.indexOf("repo answered"));
    expect(order.indexOf("releases")).toBeLessThan(order.indexOf("repo answered"));
  });

  it("keeps the data it gets", async () => {
    const { snap } = run({
      releases: json({ published_at: daysAgo(20), created_at: daysAgo(900), tag_name: "v2.0.0" }),
      mergedPulls: json([
        { merged_at: daysAgo(5), user: { login: "alice", type: "User" }, title: "ignored" },
        { merged_at: null, user: { login: "bob", type: "User" } },
      ]),
      actions: json({ total_count: 2, workflow_runs: [runOf("success", 3), runOf("failure", 4)] }),
    });
    const s = await snap();
    expect(s.release).toEqual({ published_at: daysAgo(20) });
    expect(s.closedPulls).toEqual([
      { merged_at: daysAgo(5), user: { login: "alice", type: "User" } },
      { merged_at: null, user: { login: "bob", type: "User" } },
    ]);
    expect(s.ciRuns.map((r) => r.conclusion)).toEqual(["success", "failure"]);
    expect(s.unavailable).toEqual([]);
  });

  it("drops CI runs from other branches, in case GitHub ignores the filter", async () => {
    const { snap } = run({ actions: json({ total_count: 2, workflow_runs: [runOf("failure", 1, "feature"), runOf("success", 2)] }) });
    expect((await snap()).ciRuns.map((r) => r.conclusion)).toEqual(["success"]);
  });

  it("treats releases 404 as no releases, which is a fact, not a missing signal", async () => {
    const { snap, log } = run();
    const s = await snap();
    expect(s.release).toBeNull();
    expect(s.unavailable).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it("treats 404 on pull requests or Actions as none, because the feature is turned off", async () => {
    const { snap } = run({ mergedPulls: status(404), actions: status(404) });
    const s = await snap();
    expect(s.closedPulls).toEqual([]);
    expect(s.ciRuns).toEqual([]);
    expect(s.unavailable).toEqual([]);
  });

  it("gives null for a merged-PR request that fails with 500, and still builds the snapshot", async () => {
    const { snap, log } = run({ mergedPulls: status(500) });
    const s = await snap();
    expect(s.closedPulls).toEqual([]);
    expect(s.unavailable).toEqual(["mergedPulls"]);
    expect(log).toHaveBeenCalledWith("github: mergedPulls unavailable code=UPSTREAM_ERROR status=500");
  });

  it("gives null for a malformed CI body", async () => {
    const { snap } = run({ actions: json({ workflow_runs: "lots" }) });
    const s = await snap();
    expect(s.ciRuns).toEqual([]);
    expect(s.unavailable).toEqual(["ci"]);
  });

  it("gives null for a release body that is not JSON", async () => {
    const { snap } = run({ releases: () => new Response("<html>", { status: 200 }) });
    expect((await snap()).unavailable).toEqual(["release"]);
  });

  it("gives null when the optional requests are rate limited, time out, or fail on the network", async () => {
    expect((await run({ releases: status(403), mergedPulls: status(429), actions: status(502) }).snap()).unavailable).toEqual([
      "release",
      "mergedPulls",
      "ci",
    ]);

    const gh = fakeGitHub();
    const fetch: FetchFn = (url, init) =>
      OPTIONAL.includes(fakeKind(url))
        ? new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)))
        : gh.fetch(url, init);
    const timedOut = await createGitHubClient({ fetch, log: () => {}, timeoutMs: 20 }).fetchSnapshot(ref);
    expect(timedOut.unavailable.sort()).toEqual(["ci", "mergedPulls", "release"]);
  });

  it("never lets an optional failure change the error of the original six", async () => {
    const gh = fakeGitHub({ repo: status(404), releases: status(500), actions: status(500) });
    const e = await createGitHubClient({ fetch: gh.fetch, log: () => {} })
      .fetchSnapshot(ref)
      .then(
        () => null,
        (reason: unknown) => reason,
      );
    expect(e).toBeInstanceOf(GitHubError);
    expect((e as GitHubError).code).toBe("REPO_NOT_FOUND");
  });

  it("never logs the token", async () => {
    const { snap, log } = run({ releases: status(500), mergedPulls: status(500), actions: status(500) }, { token: "secret-token" });
    await snap();
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret-token");
  });
});

describe("P7: fail-soft", () => {
  const badReply = fc.oneof(
    fc.integer({ min: 400, max: 599 }).filter((code) => code !== 404).map((code): Reply => status(code)),
    fc.constant<Reply>(() => {
      throw new TypeError("fetch failed");
    }),
    fc.constantFrom<Reply>(
      () => new Response("not json", { status: 200 }),
      json({ unexpected: true }),
      json([{ merged_at: "yesterday" }]),
      json({ published_at: 42 }),
      json(null),
    ),
  );

  it("for any status code, thrown error, or malformed body from an optional request, the snapshot still succeeds", async () => {
    await fc.assert(
      fc.asyncProperty(fc.subarray(OPTIONAL, { minLength: 1 }), badReply, async (kinds, reply) => {
        const overrides = Object.fromEntries(kinds.map((k) => [k, reply]));
        const gh = fakeGitHub(overrides);
        const fetch: FetchFn = async (url, init) => gh.fetch(url, init);
        const s = await createGitHubClient({ fetch, log: () => {} }).fetchSnapshot(ref);
        // A body that happens to parse, such as {"unexpected": true} for the release, carries no date. Either way
        // the signal gives no data and the snapshot builds.
        if (kinds.includes("releases")) expect(s.release?.published_at ?? null).toBeNull();
        if (kinds.includes("mergedPulls")) expect(s.closedPulls).toEqual([]);
        if (kinds.includes("actions")) expect(s.ciRuns).toEqual([]);
        for (const k of kinds) {
          const unparsable = s.unavailable.includes(SIGNAL_FOR[k] as never);
          if (k !== "releases") expect(unparsable).toBe(true);
        }
        expect(s.repo.full_name).toBe("acme/widget");
      }),
      { numRuns: 60 },
    );
  });
});

/** The fake's endpoint kind for a URL (same rule as fakeGitHub). */
function fakeKind(url: string): Kind {
  const u = new URL(url);
  const kind = u.pathname.split("/")[4] ?? "repo";
  if (kind === "pulls" && u.searchParams.get("state") === "closed") return "mergedPulls";
  return kind as Kind;
}
