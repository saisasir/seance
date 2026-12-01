import { describe, expect, it, vi } from "vitest";
import { ok, rawRecord } from "../../test/ecosystemFixtures";
import { fakeGitHub } from "../../test/fakeGitHub";
import { buildEcosystemRecord } from "@/lib/ecosystem";
import { createEngine } from "./engine";
import { serverEnvSchema } from "./env";
// .kiro/specs/ecosystem-record, Requirement 4.4: the engine keeps a complete record for 30 minutes and no longer.
const engine = () => createEngine({ env: serverEnvSchema.parse({ GOOGLE_API_KEY: "test-google-key-123456" }), fetch: fakeGitHub().fetch });
const record = () => buildEcosystemRecord({ owner: "acme", repo: "widget" }, rawRecord({ mapped: ok({ total: 1 }) }), new Date(0));
const T0 = Date.parse("2026-06-15T12:00:00Z");
describe("engine: the ecosystem record cache", () => {
  it("keeps a record for 30 minutes and no longer", () => {
    // The cache reads Date.now when it is built, so the clock is set before the engine exists.
    const clock = vi.spyOn(Date, "now").mockReturnValue(T0);
    try {
      const { ecosystemCache } = engine();
      ecosystemCache.set("acme/widget", record());
      clock.mockReturnValue(T0 + 29 * 60_000 + 59_000);
      expect(ecosystemCache.get("acme/widget")).toBeDefined();
      clock.mockReturnValue(T0 + 30 * 60_000 + 1_000);
      expect(ecosystemCache.get("acme/widget")).toBeUndefined();
    } finally {
      clock.mockRestore();
    }
  });
});
