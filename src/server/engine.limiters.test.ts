import { describe, expect, it } from "vitest";
import { fakeGitHub } from "../../test/fakeGitHub";
import { savedExampleReports } from "@/lib/sampleReports";
import { createEngine } from "./engine";
import { createUrlRouteHandler } from "./routeHandler";
import { serverEnvSchema } from "./env";

// community-fixes, Requirement 5.2: the report sections have their own limit, apart from the autopsy limit.

const engine = () => createEngine({ env: serverEnvSchema.parse({ GOOGLE_API_KEY: "test-google-key-123456" }), fetch: fakeGitHub().fetch });

describe("engine rate limiters", () => {
  it("lets the report sections ask 20 times a minute, then asks the caller to wait", () => {
    const { partsLimiter } = engine();
    for (let i = 0; i < 20; i++) expect(partsLimiter.check("1.2.3.4").allowed).toBe(true);
    const blocked = partsLimiter.check("1.2.3.4");
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("keeps the autopsy limit at 10 a minute", () => {
    const { limiter } = engine();
    for (let i = 0; i < 10; i++) expect(limiter.check("1.2.3.4").allowed).toBe(true);
    expect(limiter.check("1.2.3.4").allowed).toBe(false);
  });

  it("limits recovery plans to 5 a minute for one caller", () => {
    const { planLimiter } = engine();
    for (let i = 0; i < 5; i++) expect(planLimiter.check("1.2.3.4").allowed).toBe(true);
    const blocked = planLimiter.check("1.2.3.4");
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("limits recovery plans to 12 a minute across all callers, so a rotating header cannot drain the AI budget", () => {
    const { planLimiter } = engine();
    for (let i = 0; i < 12; i++) expect(planLimiter.check(`10.0.0.${i}`).allowed).toBe(true);
    expect(planLimiter.check("10.0.0.99").allowed).toBe(false);
  });

  it("does not charge the shared allowance for a caller who is already over their own limit", () => {
    const { planLimiter } = engine();
    for (let i = 0; i < 5; i++) planLimiter.check("1.2.3.4"); // uses 5 of the 12 shared slots
    for (let i = 0; i < 50; i++) expect(planLimiter.check("1.2.3.4").allowed).toBe(false); // refused, no slot used
    for (let i = 0; i < 7; i++) expect(planLimiter.check(`10.0.0.${i}`).allowed).toBe(true); // the 7 left
    expect(planLimiter.check("10.0.0.50").allowed).toBe(false);
  });

  it("keeps the plan limits apart from the autopsy and section limits", () => {
    const { planLimiter, limiter, partsLimiter } = engine();
    for (let i = 0; i < 5; i++) planLimiter.check("1.2.3.4");
    expect(planLimiter.check("1.2.3.4").allowed).toBe(false);
    expect(limiter.check("1.2.3.4").allowed).toBe(true);
    expect(partsLimiter.check("1.2.3.4").allowed).toBe(true);
  });

  it("does not let ten autopsies use up the report sections' allowance", () => {
    const { limiter, partsLimiter } = engine();
    for (let i = 0; i < 12; i++) limiter.check("1.2.3.4");
    expect(limiter.check("1.2.3.4").allowed).toBe(false);
    expect(partsLimiter.check("1.2.3.4").allowed).toBe(true);
  });
});

describe("shared ceilings, so a rotated x-forwarded-for cannot drain the GitHub token", () => {
  it("limits the report sections to 120 a minute across all callers", () => {
    const { partsLimiter } = engine();
    for (let i = 0; i < 120; i++) expect(partsLimiter.check(`10.1.${Math.floor(i / 20)}.${i % 20}`).allowed).toBe(true);
    expect(partsLimiter.check("10.9.9.9").allowed).toBe(false);
  });
  it("limits dependency check-ups to 3 a minute for one caller and 5 across all callers", () => {
    const { checkupLimiter } = engine();
    for (let i = 0; i < 3; i++) expect(checkupLimiter.check("1.2.3.4").allowed).toBe(true);
    expect(checkupLimiter.check("1.2.3.4").allowed).toBe(false);
    expect(checkupLimiter.check("5.6.7.8").allowed).toBe(true);
    expect(checkupLimiter.check("5.6.7.9").allowed).toBe(true);
    expect(checkupLimiter.check("5.6.7.10").allowed).toBe(false);
  });
});

describe("the report-section routes use the shared report-section limiter (as instances.ts wires them)", () => {
  const post = (ip: string) =>
    new Request("http://localhost/api/report/x", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ url: "https://github.com/acme/widget" }),
    });
  const handlers = () => {
    const e = engine();
    return {
      alternatives: createUrlRouteHandler({ name: "alternatives", run: (url) => e.alternatives.getAlternatives(url), limiter: e.partsLimiter, log: () => {} }),
      timeline: createUrlRouteHandler({ name: "timeline", run: (url) => e.timeline.getTimeline(url), limiter: e.partsLimiter, log: () => {} }),
    };
  };
  it("answers 429 with Retry-After to the 21st request from one caller across both routes", async () => {
    const { alternatives, timeline } = handlers();
    for (let i = 0; i < 10; i++) expect((await alternatives(post("7.7.7.7"))).status).not.toBe(429);
    for (let i = 0; i < 10; i++) expect((await timeline(post("7.7.7.7"))).status).not.toBe(429);
    const blocked = await alternatives(post("7.7.7.7"));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).not.toBeNull();
  });
  it("still serves a different caller", async () => {
    const { timeline } = handlers();
    for (let i = 0; i < 21; i++) await timeline(post("7.7.7.8"));
    expect((await timeline(post("7.7.7.9"))).status).not.toBe(429);
  });
});

describe("the engine wires the saved example reports into the alternatives comparison", () => {
  const withSaved = () => createEngine({ env: serverEnvSchema.parse({ GOOGLE_API_KEY: "test-google-key-123456" }), fetch: fakeGitHub().fetch, savedReports: savedExampleReports });
  it("compares an example grave that is served from its saved copy (not in the report cache)", async () => {
    const r = await withSaved().alternatives.getAlternatives("https://github.com/atom/atom");
    expect(r.ok && r.value.state).toBe("ready");
  });
  it("says not-ready for a repository with no saved copy and no cached report", async () => {
    const r = await withSaved().alternatives.getAlternatives("https://github.com/nobody/never-seen");
    expect(r.ok && r.value.state).toBe("not-ready");
  });
  it("says not-ready for an example grave when no saved reports were given, so the wiring is what makes the difference", async () => {
    const r = await engine().alternatives.getAlternatives("https://github.com/atom/atom");
    expect(r.ok && r.value.state).toBe("not-ready");
  });
});

describe("deep code study limiter", () => {
  it("limits Deep and Extensive studies to 2 a minute for one caller", () => {
    const { codeDeepLimiter } = engine();
    for (let i = 0; i < 2; i++) expect(codeDeepLimiter.check("1.2.3.4").allowed).toBe(true);
    const blocked = codeDeepLimiter.check("1.2.3.4");
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("limits them to 2 a minute across all callers, and keeps them apart from the report sections", () => {
    const { codeDeepLimiter, partsLimiter } = engine();
    for (let i = 0; i < 2; i++) expect(codeDeepLimiter.check(`10.0.0.${i}`).allowed).toBe(true);
    expect(codeDeepLimiter.check("10.0.0.99").allowed).toBe(false);
    expect(partsLimiter.check("10.0.0.99").allowed).toBe(true);
  });
});

describe("standard code study limiter", () => {
  it("limits the Standard study to 10 a minute per IP", () => {
    const { codeStandardLimiter } = engine();
    for (let i = 0; i < 10; i++) expect(codeStandardLimiter.check("1.2.3.4").allowed).toBe(true);
    expect(codeStandardLimiter.check("1.2.3.4").allowed).toBe(false);
  });

  it("limits it to 15 a minute across all callers, apart from the report sections", () => {
    const { codeStandardLimiter, partsLimiter } = engine();
    for (let i = 0; i < 15; i++) expect(codeStandardLimiter.check(`10.0.0.${i}`).allowed).toBe(true);
    expect(codeStandardLimiter.check("10.0.0.99").allowed).toBe(false);
    expect(partsLimiter.check("10.0.0.99").allowed).toBe(true);
  });
});