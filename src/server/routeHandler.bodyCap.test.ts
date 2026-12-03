import { describe, expect, it, vi } from "vitest";
import { NOW } from "../../test/fixtures";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { err, ok } from "@/lib/result";
import { EngineError } from "@/lib/errors";
import { createUrlRouteHandler, MAX_BODY_BYTES } from "./routeHandler";

// Security review of community-fixes: the body is size-checked before JSON.parse.

/** A request whose body arrives in chunks and has no content-length. `pulled` counts the chunks the server asked for. */
function chunkedRequest(chunkBytes: number, chunks: number) {
  const state = { pulled: 0, cancelled: false };
  const chunk = new Uint8Array(chunkBytes).fill(0x20); // spaces: valid before and after JSON
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (state.pulled >= chunks) return controller.close();
        state.pulled += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        state.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  const request = new Request("http://localhost/api/x", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: stream,
    duplex: "half",
  } as RequestInit);
  return { request, state };
}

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
    // The body itself is valid, so only the declared length can make this fail.
    const valid = JSON.stringify({ url: "https://github.com/acme/widget" });
    const res = await handler(post(valid, { "content-length": String(MAX_BODY_BYTES + 1) }));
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

  it("stops reading a chunked body as soon as it passes the cap, and never holds the rest in memory", async () => {
    const { handler, run } = setup();
    // 4,000 chunks of 1 KB would be about 4 MB. The cap is 32 KB, so reading should stop after about 33 chunks.
    const { request, state } = chunkedRequest(1024, 4000);
    const res = await handler(request);
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
    expect(state.cancelled).toBe(true);
    expect(state.pulled).toBeLessThan(100);
  });

  it("counts bytes, not characters: a body of two-byte characters that is under the cap in characters is still too big", async () => {
    const { handler, run } = setup();
    const body = JSON.stringify({ url: "https://github.com/acme/widget", pad: "é".repeat(MAX_BODY_BYTES * 0.75) });
    expect(body.length).toBeLessThan(MAX_BODY_BYTES);
    expect(new TextEncoder().encode(body).byteLength).toBeGreaterThan(MAX_BODY_BYTES);
    const res = await handler(post(body));
    expect(res.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it("reads a small chunked body that holds a multi-byte character split across chunks", async () => {
    const { handler, run } = setup();
    const bytes = new TextEncoder().encode(JSON.stringify({ url: "https://github.com/acme/widget", note: "é€😀" }));
    const split = bytes.indexOf(0xc3) + 1; // inside the two bytes of "é"
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, split));
        controller.enqueue(bytes.slice(split));
        controller.close();
      },
    });
    const request = new Request("http://localhost/api/x", { method: "POST", body: stream, duplex: "half" } as RequestInit);
    expect((await handler(request)).status).toBe(200);
    // run gets the URL and then the parsed body (a route with its own schema reads its extra fields from it).
    expect(run).toHaveBeenCalledWith("https://github.com/acme/widget", { url: "https://github.com/acme/widget" });
  });

  it("accepts a body exactly at the limit", async () => {
    const { handler } = setup();
    const base = JSON.stringify({ url: "https://github.com/acme/widget", pad: "" });
    const pad = "x".repeat(MAX_BODY_BYTES - base.length);
    const res = await handler(post(JSON.stringify({ url: "https://github.com/acme/widget", pad })));
    expect(res.status).toBe(200);
  });
});
