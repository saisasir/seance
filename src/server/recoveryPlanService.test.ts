import { describe, expect, it, vi } from "vitest";
import { rawRecord } from "../../test/ecosystemFixtures";
import { fakeGitHub, json, kindOf, status, type Kind, type Reply } from "../../test/fakeGitHub";
import { daysAgo, NOW, reportFixture, repoMeta } from "../../test/fixtures";
import { DailyCounter } from "@/lib/dailyCap";
import { buildCommunityFixes, type CommunityReport } from "@/lib/communityFixes";
import { buildEcosystemRecord, type EcosystemReport } from "@/lib/ecosystem";
import { EngineError } from "@/lib/errors";
import { planReportSchema, type PlanReport, type RawPlan } from "@/lib/recoveryPlan";
import type { Report } from "@/lib/report";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { err } from "@/lib/result";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { AnthropicError, withDailyCap, type AnthropicClient, type ChatMessage } from "./anthropic";
import { createCommunityService, type CommunityService } from "./communityService";
import { createGitHubClient } from "./github";
import { createRecoveryPlanService, PLAN_MAX_TOKENS, PLAN_TIMEOUT_MS } from "./recoveryPlanService";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsService } from "./vitalsService";

// .kiro/specs/recovery-architect, Requirements 3 and 5. No network: GitHub and the AI are both fakes.

const URL_IN = "https://github.com/acme/widget";
const SENTINEL = "SENTINEL-REPLY-TEXT";

const action = (overrides: Partial<RawPlan["actions"][number]> = {}): RawPlan["actions"][number] => ({
  title: "Revive the CI",
  area: "testing",
  priority: "high",
  why: "The default branch has no passing CI.",
  steps: ["Read the failing log"],
  evidence: ["CI"],
  ...overrides,
});

const goodPlan = (overrides: Partial<RawPlan> = {}): RawPlan => ({
  summary: "A small project that can be revived with some care.",
  actions: [action(), action({ title: "Review PR 12", area: "community", evidence: ["PR-12"], why: "An open fix is waiting." }), action({ title: "Triage issues", area: "maintenance", evidence: ["ISSUES"] })],
  risks: [{ risk: "Nobody is merging pull requests.", evidence: ["BACKLOG"] }],
  unknowns: ["Whether the tests pass locally is unknown."],
  ...overrides,
});

type Script = (string | Error)[];

/** An AI that answers from a script and records every request. */
function fakeAi(script: Script, stopReason = "end_turn") {
  const calls: { system: string; messages: ChatMessage[]; maxTokens?: number; timeoutMs?: number }[] = [];
  const client: AnthropicClient = {
    async complete(req) {
      calls.push({ system: req.system, messages: [...req.messages], ...(req.maxTokens !== undefined && { maxTokens: req.maxTokens }), ...(req.timeoutMs !== undefined && { timeoutMs: req.timeoutMs }) });
      const next = script.shift();
      if (next === undefined) throw new Error("unexpected extra AI call");
      if (next instanceof Error) throw next;
      return { text: next, stopReason };
    },
  };
  return { client, calls };
}

function setup(
  script: Script,
  options: { overrides?: Partial<Record<Kind, Reply>>; community?: CommunityService; cached?: Report; ecosystem?: EcosystemReport; dailyLimit?: number; stopReason?: string } = {},
) {
  const gh = fakeGitHub({
    repo: json(repoMeta({ archived: true })),
    forks: json([{ full_name: "carol/widget", pushed_at: daysAgo(3) }]),
    openPulls: json([{ number: 12, title: "Fix memory leak", user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) }]),
    pullFiles: json([{ filename: "src/parser.js", additions: 12, deletions: 4 }]),
    ...options.overrides,
  });
  const log = vi.fn<(m: string) => void>();
  const github = createGitHubClient({ fetch: gh.fetch, log: () => {} });
  const vitals = createVitalsService({ github, cache: new TtlCache<VitalSigns>(600_000, 50), now: () => NOW, log });
  const community = options.community ?? createCommunityService({ vitals, github, cache: new TtlCache<CommunityReport>(600_000, 50), now: () => NOW, log });
  const reports = new TtlCache<Report>(600_000, 50);
  if (options.cached) reports.set("acme/widget", options.cached);
  const ecosystem = new TtlCache<EcosystemReport>(600_000, 50);
  if (options.ecosystem) ecosystem.set("acme/widget", options.ecosystem);
  const ai = fakeAi(script, options.stopReason);
  const dailyCap = new DailyCounter(options.dailyLimit ?? 100);
  const cache = new TtlCache<PlanReport>(600_000, 50);
  const service = createRecoveryPlanService({ vitals, community, reports, ecosystem, client: withDailyCap(ai.client, dailyCap), cache, dailyCap, now: () => NOW, log });
  return { gh, ai, log, service, cache, dailyCap, ecosystem };
}

/** A community report for the repository, for the tests that need to change one field of it. */
function communityOf(): CommunityReport {
  return buildCommunityFixes(
    { owner: "acme", repo: "widget", status: "dead", activeForks: [], metadata: { defaultBranch: "main" } },
    { pulls: [], pullFiles: [], forks: [] },
    NOW,
  );
}

const count = (gh: ReturnType<typeof fakeGitHub>) => gh.calls.length;
const reply = (plan: unknown) => JSON.stringify(plan);

describe("recoveryPlanService: the ecosystem record (.kiro/specs/ecosystem-record, Requirement 5)", () => {
  const record = () => buildEcosystemRecord({ owner: "acme", repo: "widget" }, rawRecord(), new Date("2026-06-15T12:00:00Z"));
  const citing = (id: string) => reply(goodPlan({ actions: [action({ title: "Check the package", area: "dependencies", evidence: [id] }), action({ title: "Fix CI" }), action({ title: "Triage", evidence: ["ISSUES"] })] }));
  it("offers the Scorecard and each package as evidence when the record is cached", async () => {
    const { service } = setup([citing("ECO-1")], { ecosystem: record() });
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.catalogue.map((e) => e.id)).toEqual(expect.arrayContaining(["SCORECARD", "ECO-1"]));
    expect(r.value.catalogue.some((e) => e.id === "ECOSYSTEM")).toBe(false);
    expect(r.value.plan.actions.some((a) => a.title === "Check the package")).toBe(true);
    expect(r.value.removed).toBe(0);
  });
  it("says the registry facts are unknown when no record is cached, and discards a citation of a package", async () => {
    const { service, gh, ecosystem } = setup([citing("ECO-1")]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.catalogue.find((e) => e.id === "ECOSYSTEM")?.value).toContain("unknown");
    expect(r.value.catalogue.some((e) => e.id === "ECO-1")).toBe(false);
    expect(r.value.removed).toBe(1);
    // Reading never starts the registry requests and never fills the cache.
    expect(ecosystem.get("acme/widget")).toBeUndefined();
    expect(gh.calls.every((c) => new URL(c.url).hostname === "api.github.com")).toBe(true);
  });
});
describe("recoveryPlanService", () => {
  it("returns a checked, validated plan for one AI call, asking for room for a long answer", async () => {
    const { service, ai } = setup([reply(goodPlan())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(planReportSchema.safeParse(r.value).success).toBe(true);
    expect(r.value.fullName).toBe("acme/widget");
    expect(r.value.plan.actions.map((a) => a.evidence[0])).toEqual(["CI", "PR-12", "ISSUES"]);
    expect(r.value.removed).toBe(0);
    expect(r.value.catalogue.some((e) => e.id === "PR-12")).toBe(true);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.maxTokens).toBe(PLAN_MAX_TOKENS);
  });

  it("caches the plan, so a repeat request costs no AI call and no GitHub call", async () => {
    const { service, ai, gh } = setup([reply(goodPlan())]);
    await service.getPlan(URL_IN);
    const calls = count(gh);
    await service.getPlan("https://github.com/ACME/Widget");
    expect(ai.calls).toHaveLength(1);
    expect(count(gh)).toBe(calls);
  });

  it("removes invented evidence, links, dates and pull requests before the plan is shown", async () => {
    const hostile = goodPlan({
      summary: "See https://evil.example for the full story. Died 2001-01-01.",
      actions: [
        action({ evidence: ["MADE-UP"] }),
        action({ title: "Merge it", why: "Merge #999 now.", evidence: ["PR-12"] }),
        action({ title: "Fix CI", why: "Read www.evil.example first.", evidence: ["CI", "FAKE"] }),
        action({ title: "Watch the backlog", evidence: ["BACKLOG"] }),
        action({ title: "Check the license", evidence: ["LICENSE"] }),
      ],
    });
    const r = await setup([reply(hostile)]).service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.removed).toBe(2);
    expect(r.value.plan.actions.map((a) => a.title)).toEqual(["Fix CI", "Watch the backlog", "Check the license"]);
    const text = JSON.stringify(r.value.plan);
    expect(text).not.toMatch(/https?:\/\/|www\.|2001-01-01|#999/);
    expect(r.value.plan.actions[0]?.evidence).toEqual(["CI"]);
  });

  it("lowers a critical priority that cites no blocking evidence, and keeps one that does", async () => {
    const plan = goodPlan({ actions: [action({ priority: "critical", evidence: ["ISSUES"] }), action({ title: "Archived", priority: "critical", evidence: ["ARCHIVED"] }), action({ title: "x", evidence: ["LICENSE"] })] });
    const r = await setup([reply(plan)]).service.getPlan(URL_IN);
    expect(r.ok && r.value.plan.actions.map((a) => a.priority)).toEqual(["critical", "high", "high"]);
    expect(r.ok && r.value.lowered).toBe(1);
  });

  it("retries once after JSON it cannot read, and tells the AI what to fix", async () => {
    const { service, ai } = setup([`Sure! ${SENTINEL} {oops`, reply(goodPlan())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    expect(ai.calls).toHaveLength(2);
    const retry = ai.calls[1]!.messages;
    expect(retry.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(retry[2]?.content).toContain("<validation_errors>");
    expect(retry[2]?.content).toContain("not valid JSON");
  });

  it("retries when every action cites evidence that does not exist", async () => {
    const bad = goodPlan({ actions: [action({ evidence: ["X"] }), action({ evidence: ["Y"] }), action({ evidence: ["Z"] })] });
    const { service, ai } = setup([reply(bad), reply(goodPlan())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    expect(ai.calls[1]!.messages[2]?.content).toContain("evidence ID");
  });

  it("gives AI_FAILED with BAD_ANSWER after two unusable answers, and caches nothing", async () => {
    const { service, ai, cache, log } = setup([SENTINEL, SENTINEL]);
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe("AI_FAILED");
    expect(!r.ok && r.error.aiReason).toBe("BAD_ANSWER");
    expect(ai.calls).toHaveLength(2);
    expect(cache.get("acme/widget")).toBeUndefined();
    // The AI's own words are never written to the logs.
    for (const [line] of log.mock.calls) expect(line).not.toContain(SENTINEL);
  });

  it.each([
    ["no key", new AnthropicError("missing_key"), "KEY_MISSING"],
    ["a timeout", new AnthropicError("timeout"), "TIMEOUT"],
    ["a refusal", new AnthropicError("refusal"), "REFUSED"],
    ["HTTP 429", new AnthropicError("http", 429), "QUOTA"],
    ["HTTP 402", new AnthropicError("http", 402), "BILLING"],
  ] as const)("reports %s as AI_FAILED with a typed reason, and does not retry", async (_name, error, reason) => {
    const { service, ai, log } = setup([error]);
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe("AI_FAILED");
    expect(!r.ok && r.error.aiReason).toBe(reason);
    expect(ai.calls).toHaveLength(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(`reason=${reason}`));
  });

  it("rethrows an error that is not an AI error", async () => {
    const { service } = setup([new RangeError("a bug")]);
    await expect(service.getPlan(URL_IN)).rejects.toThrow(RangeError);
  });

  it("answers DAILY_LIMIT before any GitHub or AI call when the budget is gone", async () => {
    const { service, ai, gh } = setup([], { dailyLimit: 0 });
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe("DAILY_LIMIT");
    expect(!r.ok && r.error.retryAfterSeconds).toBeGreaterThan(0);
    expect(ai.calls).toHaveLength(0);
    expect(count(gh)).toBe(0);
  });

  it("counts every attempt, retries included, against the daily budget", async () => {
    const { service, dailyCap } = setup([SENTINEL, reply(goodPlan())], { dailyLimit: 5 });
    await service.getPlan(URL_IN);
    // A budget of 5, with two attempts used (the unusable answer and its retry), leaves exactly 3.
    let left = 0;
    while (dailyCap.tryConsume()) left += 1;
    expect(left).toBe(3);
  });

  it("answers DAILY_LIMIT when the budget runs out during a retry", async () => {
    const { service } = setup([SENTINEL], { dailyLimit: 1 });
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe("DAILY_LIMIT");
  });

  it("writes the plan without community evidence when that section fails", async () => {
    const failing: CommunityService = { getCommunity: async () => err(new EngineError("UPSTREAM_ERROR")) };
    const { service, ai, log } = setup([reply(goodPlan({ actions: [action(), action({ title: "b", evidence: ["STATUS"] }), action({ title: "c", evidence: ["SCORE"] })] }))], { community: failing });
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    expect(r.ok && r.value.catalogue.some((e) => e.kind === "pull" || e.kind === "fork")).toBe(false);
    expect(ai.calls[0]!.messages[0]?.content).not.toContain("PR-12");
    // The gap is stated in the evidence, so neither the AI nor the reader can take it for "nothing is waiting".
    const community = r.ok ? r.value.catalogue.find((e) => e.id === "COMMUNITY") : undefined;
    expect(community?.value).toContain("unknown");
    expect(ai.calls[0]!.messages[0]?.content).toContain("COMMUNITY | Community fixes | Community fixes: unknown.");
    expect(log).toHaveBeenCalledWith("plan: community evidence unavailable code=UPSTREAM_ERROR");
  });

  it("includes verified alternatives only when the autopsy report is already cached, and never starts an autopsy", async () => {
    const cached = reportFixture({}, { modernAlternatives: [{ name: "vitest", oneLiner: "A test runner.", verified: true, url: "https://github.com/vitest-dev/vitest" }] });
    const withReport = setup([reply(goodPlan())], { cached });
    const a = await withReport.service.getPlan(URL_IN);
    expect(a.ok && a.value.catalogue.some((e) => e.id === "ALT-vitest-dev/vitest")).toBe(true);

    const without = setup([reply(goodPlan())]);
    const b = await without.service.getPlan(URL_IN);
    expect(b.ok && b.value.catalogue.some((e) => e.kind === "alternative")).toBe(false);
    // Not having the autopsy report is stated as unknown, never left as a silent gap.
    expect(b.ok && b.value.catalogue.find((e) => e.id === "ALTERNATIVES")?.value).toContain("unknown");
    expect(without.ai.calls).toHaveLength(1);
  });

  it("shares one AI call between simultaneous requests for the same repository", async () => {
    const { service, ai } = setup([reply(goodPlan())]);
    const [a, b, c] = await Promise.all([service.getPlan(URL_IN), service.getPlan("https://github.com/ACME/widget"), service.getPlan(URL_IN)]);
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, true]);
    expect(ai.calls).toHaveLength(1);
  });

  it("lets a later request try again after a shared request failed", async () => {
    const { service, ai } = setup([new AnthropicError("timeout"), reply(goodPlan())]);
    const [first, second] = await Promise.all([service.getPlan(URL_IN), service.getPlan(URL_IN)]);
    expect(!first.ok && first.error.code).toBe("AI_FAILED");
    expect(!second.ok && second.error.code).toBe("AI_FAILED");
    expect(ai.calls).toHaveLength(1);
    const retry = await service.getPlan(URL_IN);
    expect(retry.ok).toBe(true);
    expect(ai.calls).toHaveLength(2);
  });

  it("does not cache a plan written while the community section was unavailable", async () => {
    const failing: CommunityService = { getCommunity: async () => err(new EngineError("UPSTREAM_ERROR")) };
    const { service, ai, cache } = setup([reply(goodPlan()), reply(goodPlan())], { community: failing });
    expect((await service.getPlan(URL_IN)).ok).toBe(true);
    expect(cache.get("acme/widget")).toBeUndefined();
    expect((await service.getPlan(URL_IN)).ok).toBe(true);
    expect(ai.calls).toHaveLength(2);
  });

  it("does not cache a plan built from a partial community section, and caches a complete one", async () => {
    const partial: CommunityService = {
      getCommunity: async () => ({ ok: true, value: { ...communityOf(), complete: false } }),
    };
    const a = setup([reply(goodPlan())], { community: partial });
    await a.service.getPlan(URL_IN);
    expect(a.cache.get("acme/widget")).toBeUndefined();

    const b = setup([reply(goodPlan())]);
    await b.service.getPlan(URL_IN);
    expect(b.cache.get("acme/widget")).toBeDefined();
  });

  it("logs a provider's error type only when it is a plain word", async () => {
    const plain = setup([new AnthropicError("http", 400, "invalid_request_error")]);
    await plain.service.getPlan(URL_IN);
    expect(plain.log).toHaveBeenCalledWith(expect.stringContaining("type=invalid_request_error"));

    const hostile = setup([new AnthropicError("http", 400, "x\nplan: forged line reason=OK\r\nmore")]);
    await hostile.service.getPlan(URL_IN);
    for (const [line] of hostile.log.mock.calls) {
      expect(line).not.toContain("forged");
      expect(line).not.toMatch(/[\r\n]/);
    }
    expect(hostile.log).toHaveBeenCalledWith(expect.stringContaining("type=none"));
  });

  it("logs the provider's stop reason only when it is a plain word", async () => {
    const plain = setup(["{oops", "{oops"], { stopReason: "max_tokens" });
    await plain.service.getPlan(URL_IN);
    expect(plain.log).toHaveBeenCalledWith(expect.stringContaining("stop=max_tokens"));

    const hostile = setup(["{oops", "{oops"], { stopReason: "bad\nplan: forged line reason=OK" });
    await hostile.service.getPlan(URL_IN);
    for (const [line] of hostile.log.mock.calls) {
      expect(line).not.toContain("forged");
      expect(line).not.toMatch(/[\r\n]/);
    }
    expect(hostile.log).toHaveBeenCalledWith(expect.stringContaining("stop=other"));
  });

  it("does not leave the AI's own words or a key-like value in its logs or in the error", async () => {
    const { service, log } = setup([`${SENTINEL} sk-test-should-never-be-logged`, SENTINEL]);
    const r = await service.getPlan(URL_IN);
    expect(JSON.stringify(!r.ok ? r.error.toJSON() : {})).not.toContain("should-never-be-logged");
    for (const [line] of log.mock.calls) expect(line).not.toMatch(/SENTINEL|should-never-be-logged/);
  });

  it.each([
    ["rate limited", 403],
    ["rate limited (429)", 429],
    ["a server error", 500],
  ])("passes on a typed error and makes no AI call when GitHub answers %s for the repository", async (_name, code) => {
    const { service, ai } = setup([], { overrides: { repo: status(code) } });
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe(code === 500 ? "UPSTREAM_ERROR" : "GITHUB_RATE_LIMITED");
    expect(ai.calls).toHaveLength(0);
  });

  it.each([
    // No pull request list, and the forks have nothing: nothing found, but that is not a known "none".
    ["pull requests", { openPulls: status(403) }, "so the answer is unknown"],
    // A pull request finding exists, and the fork compare was refused: the finding stays, and the gap is named.
    ["forks", { compare: status(429) }, "Part of the sample went unanswered"],
  ] as const)("still writes the plan when GitHub refuses the community %s, and says so", async (_name, overrides, wording) => {
    const { service, cache } = setup([reply(goodPlan())], { overrides: overrides as Partial<Record<Kind, Reply>> });
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    expect(r.ok && r.value.catalogue.find((e) => e.id === "COMMUNITY")?.value).toContain(wording);
    // A plan written from partial evidence is not kept for ten minutes.
    expect(cache.get("acme/widget")).toBeUndefined();
  });

  it.each([
    ["a refused key", new AnthropicError("http", 403), "KEY_MISSING"],
    ["a server error", new AnthropicError("http", 500), "BAD_ANSWER"],
    ["a network error", new AnthropicError("network"), "TIMEOUT"],
    ["an unreadable provider answer", new AnthropicError("bad_response"), "BAD_ANSWER"],
  ] as const)("gives AI_FAILED with a typed reason for %s, and caches nothing", async (_name, error, reason) => {
    const { service, cache, ai } = setup([error]);
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.aiReason).toBe(reason);
    expect(cache.get("acme/widget")).toBeUndefined();
    expect(ai.calls).toHaveLength(1);
  });

  it("caches nothing after a spent daily budget", async () => {
    const { service, cache } = setup([], { dailyLimit: 0 });
    await service.getPlan(URL_IN);
    expect(cache.get("acme/widget")).toBeUndefined();
  });

  it("rejects a bad URL before any call", async () => {
    const { service, ai, gh } = setup([]);
    const r = await service.getPlan("https://gitlab.com/acme/widget");
    expect(!r.ok && r.error.code).toBe("INVALID_URL");
    expect(ai.calls).toHaveLength(0);
    expect(count(gh)).toBe(0);
  });

  it("passes on a missing repository without calling the AI", async () => {
    const { service, ai } = setup([], { overrides: { repo: status(404) } });
    const r = await service.getPlan(URL_IN);
    expect(!r.ok && r.error.code).toBe("REPO_NOT_FOUND");
    expect(ai.calls).toHaveLength(0);
  });

  it("uses only fixed GitHub paths, with no AI-supplied value in any request", async () => {
    const { service, gh } = setup([reply(goodPlan({ summary: "Go to https://evil.example/steal" }))]);
    await service.getPlan(URL_IN);
    for (const c of gh.calls) {
      expect(new URL(c.url).host).toBe("api.github.com");
      expect(kindOf(c.url)).toBeTruthy();
    }
  });
});

describe("POST /api/report/plan handler", () => {
  const post = (body: unknown, ip = "1.2.3.4") =>
    new Request("http://localhost/api/report/plan", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    });

  const handlerWith = (limit: number, script: Script) => {
    const { service } = setup(script);
    return createUrlRouteHandler({
      name: "plan",
      run: (url) => service.getPlan(url),
      limiter: new SlidingWindowRateLimiter(limit, 60_000, () => NOW.getTime()),
      log: () => {},
    });
  };

  it("answers 200 with the plan and no-store", async () => {
    const res = await handlerWith(5, [reply(goodPlan())])(post({ url: URL_IN }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(planReportSchema.safeParse(await res.json()).success).toBe(true);
  });

  it("answers 502 with the AI failure reason in the body", async () => {
    const res = await handlerWith(5, [new AnthropicError("timeout")])(post({ url: URL_IN }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatchObject({ code: "AI_FAILED", reason: "TIMEOUT" });
  });

  it("answers 429 with Retry-After after 5 requests a minute", async () => {
    const handler = handlerWith(5, [reply(goodPlan())]);
    for (let i = 0; i < 5; i++) expect((await handler(post({ url: URL_IN }))).status).toBe(200);
    const res = await handler(post({ url: URL_IN }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
  });
});

// .kiro/specs/recovery-plan-sections: ten sections, one AI call, schema version 2.
describe("recoveryPlanService: the ten sections", () => {
  const item = (text: string, evidence: string[]) => ({ text, evidence });
  const full = (overrides: Partial<RawPlan> = {}): RawPlan =>
    goodPlan({
      rootCauses: [item("The last human commit is old.", ["ACTIVITY"])],
      currentState: [{ ...item("The license is known.", ["LICENSE"]), state: "works" }],
      migration: [item("Dependencies are not checked yet.", ["DEPENDENCIES"])],
      testing: [item("Get CI green first.", ["CI"])],
      deployment: [item("Release only after the tests pass.", ["CI", "STATUS"])],
      roadmap: { firstWeek: [item("Read the open pull request.", ["PR-12"])], firstMonth: [item("Triage the backlog.", ["BACKLOG"])], later: [] },
      decision: { verdict: "fork", reasons: [item("The repository is archived.", ["ARCHIVED"])] },
      ...overrides,
    });

  it("returns every section in a schema version 2 report, for one AI call with a longer timeout", async () => {
    const { service, ai } = setup([reply(full())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.schemaVersion).toBe(2);
    expect(r.value.plan.rootCauses[0]?.evidence).toEqual(["ACTIVITY"]);
    expect(r.value.plan.roadmap.firstWeek[0]?.evidence).toEqual(["PR-12"]);
    expect(r.value.plan.roadmap.later).toEqual([]);
    expect(r.value.plan.decision.verdict).toBe("fork");
    expect(r.value.plan.decision.recommendation?.kind).toBe("review-pulls");
    expect(r.value.removed).toBe(0);
    expect(r.value.capped).toBe(0);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.timeoutMs).toBe(PLAN_TIMEOUT_MS);
    expect(PLAN_TIMEOUT_MS).toBeGreaterThan(30_000);
  });

  it("tells the AI which verdicts are allowed, and that the code's recommendation is evidence", async () => {
    const { service, ai } = setup([reply(full())]);
    await service.getPlan(URL_IN);
    const user = ai.calls[0]?.messages[0]?.content ?? "";
    expect(user).toContain("Allowed decision verdicts: go, fork.");
    expect(user).toContain("RECOMMENDATION | Code recommendation | Code recommendation: Review the unmerged fixes.");
  });

  it("drops a verdict that contradicts the code, without a retry, and keeps the code's recommendation", async () => {
    const { service, ai } = setup([reply(full({ decision: { verdict: "do-not-revive", reasons: [item("Archived.", ["ARCHIVED"])] } }))]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.plan.decision).toMatchObject({ verdict: null, reasons: [], conflict: true });
    expect(r.value.plan.decision.recommendation?.kind).toBe("review-pulls");
    expect(ai.calls).toHaveLength(1);
  });

  it("removes invented evidence from the new sections and counts it, with the cap counted apart", async () => {
    const many = Array.from({ length: 5 }, (_, n) => item(`Step ${n}.`, ["CI"]));
    const r = await setup([reply(full({ testing: [item("Invented.", ["MADE-UP"]), ...many], migration: [item("Merge #999.", ["CI"])] }))]).service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.plan.testing).toHaveLength(4);
    expect(r.value.plan.migration).toEqual([]);
    expect(r.value.removed).toBe(2);
    expect(r.value.capped).toBe(1);
  });

  it("accepts a reply that has only the four old fields, and shows every new section as empty", async () => {
    const { service, ai } = setup([reply(goodPlan())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.plan.rootCauses).toEqual([]);
    expect(r.value.plan.decision.verdict).toBeNull();
    expect(ai.calls).toHaveLength(1);
  });

  it("asks again, once, when a section has the wrong shape, and says which section", async () => {
    const bad = { ...full(), testing: [{ text: "x".repeat(401), evidence: ["CI"] }] };
    const { service, ai } = setup([reply(bad), reply(full())]);
    const r = await service.getPlan(URL_IN);
    expect(r.ok).toBe(true);
    expect(ai.calls).toHaveLength(2);
    expect(ai.calls[1]?.messages.at(-1)?.content).toContain("testing");
  });

  it("every attempt counts against the daily cap, as before", async () => {
    const { service, dailyCap } = setup([reply({ nope: true }), reply(full())], { dailyLimit: 2 });
    expect(dailyCap.exhausted()).toBe(false);
    await service.getPlan(URL_IN);
    expect(dailyCap.exhausted()).toBe(true);
  });
});