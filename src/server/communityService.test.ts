import { describe, expect, it, vi } from "vitest";
import { daysAgo, NOW, repoMeta } from "../../test/fixtures";
import { fakeGitHub, json, kindOf, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { communityReportSchema, type CommunityReport } from "@/lib/communityFixes";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createCommunityService } from "./communityService";
import { createGitHubClient } from "./github";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsService } from "./vitalsService";

// .kiro/specs/community-fixes, Requirement 5.

const URL_IN = "https://github.com/acme/widget";

const compareBody = {
  status: "diverged",
  ahead_by: 3,
  total_commits: 3,
  commits: ["Fix crash", "Add types", "Support Node 22"].map((message, i) => ({
    sha: `abc12${i}0`,
    author: { login: "carol", type: "User" },
    commit: { message, author: { name: "carol", date: daysAgo(30 - i) } },
  })),
  files: [{ filename: "lib/a.js", additions: 3, deletions: 1 }],
};

function setup(overrides: Partial<Record<Kind, Reply>> = {}) {
  const gh = fakeGitHub({
    repo: json(repoMeta({ archived: true })),
    forks: json([{ full_name: "carol/widget", pushed_at: daysAgo(3) }]),
    openPulls: json([
      { number: 7, title: "Fix memory leak", user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) },
    ]),
    pullFiles: json([{ filename: "src/parser.js", additions: 12, deletions: 4 }]),
    compare: json(compareBody),
    ...overrides,
  });
  const log = vi.fn<(m: string) => void>();
  const github = createGitHubClient({ fetch: gh.fetch, log });
  const vitals = createVitalsService({ github, cache: new TtlCache<VitalSigns>(600_000, 50), now: () => NOW, log });
  const service = createCommunityService({ vitals, github, cache: new TtlCache<CommunityReport>(600_000, 50), now: () => NOW, log });
  return { gh, log, vitals, service };
}

const count = (gh: ReturnType<typeof fakeGitHub>, kinds: Kind[]) => gh.calls.filter((c) => kinds.includes(kindOf(c.url))).length;
const COMMUNITY: Kind[] = ["openPulls", "pullFiles", "compare"];

describe("communityService", () => {
  it("returns a validated report with pull request and fork findings", async () => {
    const { service } = setup();
    const result = await service.getCommunity(URL_IN);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(communityReportSchema.safeParse(result.value).success).toBe(true);
    expect(result.value.status).toBe("dead");
    expect(result.value.findings.map((f) => f.id)).toEqual(["PR-7", "FORK-carol/widget"]);
    expect(result.value.recommendation.kind).toBe("adopt-fork");
  });

  it("reuses cached vital signs, so a loaded report costs only the community calls", async () => {
    const { gh, vitals, service } = setup();
    await vitals.getVitals(URL_IN);
    const before = gh.calls.length;
    await service.getCommunity(URL_IN);
    expect(gh.calls.length - before).toBe(count(gh, COMMUNITY));
    expect(count(gh, COMMUNITY)).toBe(3);
  });

  it("caches the section for repeat requests", async () => {
    const { gh, service } = setup();
    await service.getCommunity(URL_IN);
    const calls = gh.calls.length;
    await service.getCommunity("https://github.com/ACME/Widget");
    expect(gh.calls.length).toBe(calls);
  });

  it.each([
    ["the pull request list failed and there are no forks", { openPulls: status(503), forks: json([]) }],
    ["one compare failed", { compare: status(503) }],
    ["a pull request's files failed", { pullFiles: status(500) }],
  ] as const)("does not cache a partial section when %s", async (_name, overrides) => {
    const { gh, service } = setup(overrides as Partial<Record<Kind, Reply>>);
    const first = await service.getCommunity(URL_IN);
    expect(first.ok && first.value.complete).toBe(false);
    const before = count(gh, COMMUNITY);
    await service.getCommunity(URL_IN);
    expect(count(gh, COMMUNITY)).toBeGreaterThan(before);
  });

  it("does not cache a section where GitHub answered nothing, so the next request tries again", async () => {
    const { gh, service } = setup({ openPulls: status(503), compare: status(503) });
    const first = await service.getCommunity(URL_IN);
    expect(first.ok && first.value.pulls.available).toBe(false);
    const before = count(gh, COMMUNITY);
    await service.getCommunity(URL_IN);
    expect(count(gh, COMMUNITY)).toBeGreaterThan(before);
  });

  it("rejects a bad URL before any GitHub call", async () => {
    const { gh, service } = setup();
    const result = await service.getCommunity("https://gitlab.com/acme/widget");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_URL");
    expect(gh.calls).toHaveLength(0);
  });

  it("passes on the vital signs error, such as a missing repository", async () => {
    const { gh, service } = setup({ repo: status(404) });
    const result = await service.getCommunity(URL_IN);
    expect(!result.ok && result.error.code).toBe("REPO_NOT_FOUND");
    expect(count(gh, COMMUNITY)).toBe(0);
  });

  it("uses the canonical name after a rename", async () => {
    const { gh, service } = setup({ repo: json(repoMeta({ full_name: "acme/gadget", archived: true })) });
    await service.getCommunity(URL_IN);
    const list = gh.calls.find((c) => kindOf(c.url) === "openPulls");
    expect(new URL(list!.url).pathname).toBe("/repos/acme/gadget/pulls");
  });
});

describe("POST /api/report/community handler", () => {
  const post = (body: unknown, ip = "1.2.3.4") =>
    new Request("http://localhost/api/report/community", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  const handlerFor = (limit = 40) => {
    const { service } = setup();
    return createUrlRouteHandler({
      name: "community",
      run: (url) => service.getCommunity(url),
      limiter: new SlidingWindowRateLimiter(limit, 60_000, () => NOW.getTime()),
      log: () => {},
    });
  };

  it("answers 200 with the report and no-store", async () => {
    const res = await handlerFor()(post({ url: URL_IN }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(communityReportSchema.safeParse(await res.json()).success).toBe(true);
  });

  it("answers 400 for a malformed body", async () => {
    const res = await handlerFor()(post("{not json"));
    expect(res.status).toBe(400);
  });

  it("answers 429 with Retry-After past its own limit", async () => {
    const handler = handlerFor(1);
    await handler(post({ url: URL_IN }));
    const res = await handler(post({ url: URL_IN }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
  });
});
