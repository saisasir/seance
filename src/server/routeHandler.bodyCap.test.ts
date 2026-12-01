import { describe, expect, it, vi } from "vitest";
import { NOW } from "../../test/fixtures";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { err, ok } from "@/lib/result";
import { EngineError } from "@/lib/errors";
import { createUrlRouteHandler, MAX_BODY_BYTES } from "./routeHandler";

// Security review of community-fixes: the body is size-checked before JSON.parse.

const setup = () => {
  const run = vi.fn(async (url: string) => (url.includes("github.com") ? ok({ seen: url }) : err(new EngineError("INVALID_URL"))));
  const handler = createUrlRouteHandler({
    name: "test",
    run,
    limiter: new SlidingWindowRateLimiter(100, 60_000, () => NOW.getTime()),
    log: () => {},
  });
  return { run, handler };
};

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

describe("request body size cap", () => {
  it("accepts a normal body", async () => {
    const { handler, run } = setup();
    const res = await handler(post(JSON.stringify({ url: "https://github.com/acme/widget" })));
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalledOnce();
  });

  it("rejects a declared oversize body as INVALID_REQUEST without running anything", async () => {
    const { handler, run } = setup();
    const res = await handler(post("{}", { "content-length": String(MAX_BODY_BYTES + 1) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_REQUEST");
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects an oversize body that did not declare its length", async () => {
    const { handler, run } = setup();
    const big = JSON.stringify({ url: "https://github.com/acme/widget", pad: "x".repeat(MAX_BODY_BYTES) });
    const res = await handler(post(big));
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it("accepts a body exactly at the limit", async () => {
    const { handler } = setup();
    const base = JSON.stringify({ url: "https://github.com/acme/widget", pad: "" });
    const pad = "x".repeat(MAX_BODY_BYTES - base.length);
    const res = await handler(post(JSON.stringify({ url: "https://github.com/acme/widget", pad })));
    expect(res.status).toBe(200);
  });
});
