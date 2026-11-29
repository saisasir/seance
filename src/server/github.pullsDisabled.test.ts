import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { delayed, fakeGitHub, json, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { NOW, repoMeta, validAutopsy } from "../../test/fixtures";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { reportSchema, type Report } from "@/lib/report";
import { vitalSignsSchema, type VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { backlogFrom, computeVitalSigns, PULL_LIMIT } from "@/lib/vitals";
import { createAlternativesVerifier } from "./alternativesVerifier";
import type { AnthropicClient } from "./anthropic";
import { createAutopsyGenerator, createAutopsyService } from "./autopsyService";
import { createGitHubClient, GitHubError, type FetchFn } from "./github";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsHandler } from "./vitalsHandler";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;
const REF = { owner: "acme", repo: "widget" };
const LIVE_STATUSES = ["alive", "complete", "dead"];

/** Mirrors jaredreich/pell: metadata 200, issues disabled (410), pull requests disabled (404). */
const pellLike = (overrides: Partial<Record<Kind, Reply>> = {}) =>
  fakeGitHub({ repo: json(repoMeta({ open_issues_count: 0 })), issues: status(410), pulls: status(404), ...overrides });

const emptyBacklog = (openIssues: number) => ({
  openIssues,
  openPullRequests: 0,
  pullRequestLimitReached: false,
  daysSinceOldestOpenPullRequest: null,
});

const post = (path: string) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.9" },
    body: JSON.stringify({ url: "https://github.com/acme/widget" }),
  });

/**
 * Property 1: Bug Condition - Disabled pull requests give an empty pulls list.
 * **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4**
 */
describe("pull requests disabled (pulls answers 404)", () => {
  it("fetchSnapshot resolves with no pull requests and no issues", async () => {
    const fake = pellLike();
    const snap = createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF);
    await expect(snap).resolves.toMatchObject({ pulls: [], issues: [] });
  });

  it("computeVitalSigns reports zero open pull requests and a normal status", async () => {
    const snap = await createGitHubClient({ fetch: pellLike().fetch }).fetchSnapshot(REF);
    const v = computeVitalSigns(REF, snap, NOW);
    expect(v.backlog).toEqual(emptyBacklog(0));
    expect(LIVE_STATUSES).toContain(v.status);
    expect(vitalSignsSchema.safeParse(v).success).toBe(true);
  });

  it("keeps openIssues equal to open_issues_count when pulls is 404", async () => {
    const fake = pellLike({ repo: json(repoMeta({ open_issues_count: 7 })) });
    const snap = await createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF);
    const v = computeVitalSigns(REF, snap, NOW);
    expect(v.backlog.openIssues).toBe(7);
    expect(v.backlog.openPullRequests).toBe(0);
  });

  it("property: any open_issues_count, issues healthy or disabled, pulls 404 gives an empty pulls list", async () => {
    await fc.assert(
      fc.asyncProperty(fc.nat({ max: 10_000 }), fc.boolean(), async (openIssuesCount, issuesDisabled) => {
        const fake = fakeGitHub({
          repo: json(repoMeta({ open_issues_count: openIssuesCount })),
          pulls: status(404),
          ...(issuesDisabled && { issues: status(410) }),
        });
        const snap = await createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF);
        const v = computeVitalSigns(REF, snap, NOW);
        expect(snap.pulls).toEqual([]);
        expect(v.backlog).toEqual(emptyBacklog(Math.max(0, openIssuesCount)));
        expect(LIVE_STATUSES).toContain(v.status);
        expect(vitalSignsSchema.safeParse(v).success).toBe(true);
      }),
      { numRuns: 50 },
    );
  });

  it("POST /api/vitals answers 200 with valid VitalSigns", async () => {
    const fake = pellLike();
    const log = vi.fn<(message: string) => void>();
    const service = createVitalsService({
      github: createGitHubClient({ fetch: fake.fetch }),
      cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500, () => NOW.getTime()),
      now: () => NOW,
      log,
    });
    const handler = createVitalsHandler({ service, limiter: new SlidingWindowRateLimiter(10, 60_000, () => NOW.getTime()), log });

    const res = await handler(post("/api/vitals"));
    const body: unknown = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(vitalSignsSchema.safeParse(body).success).toBe(true);
    expect(log).not.toHaveBeenCalledWith("vitals: GitHub UPSTREAM_ERROR status=404");
  });

  it("POST /api/autopsy answers 200 with a valid report and zero open pull requests", async () => {
    const fake = pellLike();
    const now = () => NOW.getTime();
    const log = vi.fn<(message: string) => void>();
    const ai: AnthropicClient = {
      complete: vi.fn(async () => ({ text: JSON.stringify(validAutopsy()), stopReason: "end_turn" })),
    };
    const service = createAutopsyService({
      vitals: createVitalsService({
        github: createGitHubClient({ fetch: fake.fetch }),
        cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500, now),
        now: () => NOW,
        log,
      }),
      generator: createAutopsyGenerator({ client: ai, log }),
      alternatives: createAlternativesVerifier({ github: { searchRepositories: async () => [] }, log }),
      cache: new TtlCache<Report>(TEN_MINUTES, 500, now),
      savedReports: { get: () => null },
      log,
    });
    const handler = createUrlRouteHandler({
      name: "autopsy",
      run: (url) => service.getAutopsy(url),
      limiter: new SlidingWindowRateLimiter(1000, 60_000, now),
      log,
    });

    const res = await handler(post("/api/autopsy"));
    const body: unknown = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    const parsed = reportSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.vitals.backlog.openPullRequests).toBe(0);
  });
});

async function failure(promise: Promise<unknown>): Promise<GitHubError> {
  const e = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(e instanceof GitHubError)) throw new Error(`Expected GitHubError, got ${String(e)}`);
  return e;
}

/** The pre-fix fail() mapping for a non-2xx status, written out as the oracle. */
const oldFailCode = (s: number) => (s === 403 || s === 429 ? "GITHUB_RATE_LIMITED" : "UPSTREAM_ERROR");

/**
 * Property 2: Preservation - Every non-404 pulls answer behaves as before.
 * Observed on the unfixed code; the fix must keep every result here.
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.10**
 */
describe("Property 2: Preservation (bug condition false)", () => {
  it.each<[string, Partial<Record<Kind, Reply>>, string, number | null]>([
    ["metadata 404 with pulls 404", { repo: status(404), pulls: status(404) }, "REPO_NOT_FOUND", 404],
    ["metadata 404 (slow) with pulls 404", { repo: delayed(20, status(404)), pulls: status(404) }, "REPO_NOT_FOUND", 404],
    ["commits 403 with pulls 404", { commits: status(403), pulls: status(404) }, "GITHUB_RATE_LIMITED", 403],
    ["pulls 403", { pulls: status(403) }, "GITHUB_RATE_LIMITED", 403],
    ["pulls 429", { pulls: status(429) }, "GITHUB_RATE_LIMITED", 429],
    ["pulls 401", { pulls: status(401) }, "UPSTREAM_ERROR", 401],
    ["pulls 410", { pulls: status(410) }, "UPSTREAM_ERROR", 410],
    ["pulls 422", { pulls: status(422) }, "UPSTREAM_ERROR", 422],
    ["pulls 500", { pulls: status(500) }, "UPSTREAM_ERROR", 500],
    ["pulls with the wrong shape", { pulls: json([{ created_at: 42 }]) }, "UPSTREAM_ERROR", 200],
    ["pulls body is not JSON", { pulls: () => new Response("<html>") }, "UPSTREAM_ERROR", 200],
  ])("%s -> %s", async (_name, overrides, code, httpStatus) => {
    const e = await failure(createGitHubClient({ fetch: fakeGitHub(overrides).fetch }).fetchSnapshot(REF));
    expect(e.code).toBe(code);
    expect(e.status).toBe(httpStatus);
  });

  it("maps a thrown pulls fetch to NETWORK_ERROR", async () => {
    const healthy = fakeGitHub();
    const fetch: FetchFn = async (url, init) => {
      if (new URL(url).pathname.endsWith("/pulls")) throw new TypeError("fetch failed");
      return healthy.fetch(url, init);
    };
    const e = await failure(createGitHubClient({ fetch }).fetchSnapshot(REF));
    expect(e.code).toBe("NETWORK_ERROR");
    expect(e.status).toBeNull();
  });

  it("still treats commits 409, issues 410, and README 404 as empty data", async () => {
    const fake = fakeGitHub({ commits: status(409), issues: status(410), readme: status(404) });
    const snap = await createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF);
    expect(snap.commits).toEqual([]);
    expect(snap.issues).toEqual([]);
    expect(snap.readme).toBeNull();
  });

  it("never puts the token in a pulls 403 error", async () => {
    const fake = fakeGitHub({ pulls: status(403) });
    const e = await failure(createGitHubClient({ fetch: fake.fetch, token: "secret-token" }).fetchSnapshot(REF));
    expect(e.message).not.toContain("secret-token");
    expect(String(e.cause)).not.toContain("secret-token");
  });

  it("property: a pulls status in 400-599 other than 404 keeps the old fail() mapping", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 400, max: 599 }).filter((s) => s !== 404),
        async (s) => {
          const fake = fakeGitHub({ pulls: status(s) });
          const e = await failure(createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF));
          expect(e.code).toBe(oldFailCode(s));
          expect(e.status).toBe(s);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("property: a valid pulls list gives the same pulls and backlog", async () => {
    const pullArb = fc
      .date({ min: new Date("2008-01-01"), max: NOW, noInvalidDate: true })
      .map((d) => ({ created_at: d.toISOString() }));
    await fc.assert(
      fc.asyncProperty(fc.array(pullArb, { minLength: 0, maxLength: PULL_LIMIT }), async (list) => {
        const fake = fakeGitHub({ pulls: json(list) });
        const snap = await createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF);
        expect(snap.pulls).toEqual(list);
        expect(computeVitalSigns(REF, snap, NOW).backlog).toEqual(backlogFrom(snap.repo, list, NOW));
      }),
      { numRuns: 50 },
    );
  });
});

/**
 * The fixed priority order (metadata, commits, issues, pulls, forks, README) applied to the new pulls 404 outcome.
 * **Validates: Requirements 2.1, 3.2**
 */
describe("after the fix: the priority order applies to the new outcome", () => {
  it("pulls 404 with forks 500 fails with the forks error", async () => {
    const fake = fakeGitHub({ pulls: status(404), forks: status(500) });
    const e = await failure(createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(REF));
    expect(e.code).toBe("UPSTREAM_ERROR");
    expect(e.status).toBe(500);
  });
});

/**
 * No secrets in the 200 answer for a repository with pull requests disabled.
 * **Validates: Requirements 2.4, 3.10**
 */
describe("pull requests disabled: no secrets in the response", () => {
  it("POST /api/vitals body never contains the GitHub token", async () => {
    const fake = pellLike();
    const log = vi.fn<(message: string) => void>();
    const service = createVitalsService({
      github: createGitHubClient({ fetch: fake.fetch, token: "secret-token" }),
      cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500, () => NOW.getTime()),
      now: () => NOW,
      log,
    });
    const handler = createVitalsHandler({ service, limiter: new SlidingWindowRateLimiter(10, 60_000, () => NOW.getTime()), log });

    const res = await handler(post("/api/vitals"));
    const text = await res.text();
    expect(res.status, text).toBe(200);
    expect(text).not.toContain("secret-token");
  });
});
