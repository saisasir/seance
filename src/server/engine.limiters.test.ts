import { describe, expect, it } from "vitest";
import { fakeGitHub } from "../../test/fakeGitHub";
import { createEngine } from "./engine";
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