import { describe, expect, it, vi } from "vitest";
// The report-section handlers share one limiter. The body is invalid on purpose: the limiter runs first, so a 400 means
// "let in" and a 429 means "turned away", and no request reaches GitHub or a registry.
vi.stubEnv("GOOGLE_API_KEY", "test-google-key-123456");
const request = (ip: string) => new Request("http://localhost/api/report/x", { method: "POST", body: "{}", headers: { "x-forwarded-for": ip } });
// The first import builds the whole engine, which can take longer than the default 5 seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });
describe("instances: the report sections share the sections limiter", () => {
  it("lets the ecosystem route in 20 times a minute per caller, then asks the caller to wait", async () => {
    const { ecosystemHandler } = await import("./instances");
    for (let i = 0; i < 20; i++) expect((await ecosystemHandler(request("9.9.9.9"))).status).toBe(400);
    expect((await ecosystemHandler(request("9.9.9.9"))).status).toBe(429);
  });
  it("counts the ecosystem and community routes against the same allowance", async () => {
    const { ecosystemHandler, communityHandler } = await import("./instances");
    for (let i = 0; i < 10; i++) await ecosystemHandler(request("8.8.8.8"));
    for (let i = 0; i < 10; i++) await communityHandler(request("8.8.8.8"));
    expect((await ecosystemHandler(request("8.8.8.8"))).status).toBe(429);
  });
  it("keeps the ecosystem route apart from the autopsy limit", async () => {
    const { ecosystemHandler, autopsyHandler } = await import("./instances");
    for (let i = 0; i < 12; i++) await autopsyHandler(request("7.7.7.7"));
    expect((await autopsyHandler(request("7.7.7.7"))).status).toBe(429);
    expect((await ecosystemHandler(request("7.7.7.7"))).status).toBe(400);
  });
});
