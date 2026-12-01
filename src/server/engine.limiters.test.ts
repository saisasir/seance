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

  it("does not let ten autopsies use up the report sections' allowance", () => {
    const { limiter, partsLimiter } = engine();
    for (let i = 0; i < 12; i++) limiter.check("1.2.3.4");
    expect(limiter.check("1.2.3.4").allowed).toBe(false);
    expect(partsLimiter.check("1.2.3.4").allowed).toBe(true);
  });
});
