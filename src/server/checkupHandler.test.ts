import { describe, expect, it, vi } from "vitest";
import { doneEvent, row, startEvent } from "../../test/checkupFixtures";
import type { CheckupEvent } from "@/lib/checkup";
import { createLineSplitter } from "@/lib/ndjson";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { createCheckupHandler, MAX_CHECKUP_BODY_BYTES } from "./checkupHandler";
import type { CheckupInput, CheckupService } from "./checkupService";

// .kiro/specs/dependency-checkup, Requirement 6.1.
const req = (body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  new Request("http://localhost/api/checkup", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "x-forwarded-for": "1.2.3.4", ...headers }, ...(signal && { signal }) });
const allow = { check: () => ({ allowed: true as const }) };

function service(events: CheckupEvent[]) {
  const inputs: CheckupInput[] = [];
  const signals: AbortSignal[] = [];
  let returned = false;
  const s: CheckupService = {
    scan(input, signal) {
      inputs.push(input);
      signals.push(signal);
      async function* gen(): AsyncGenerator<CheckupEvent, void, void> {
        try {
          for (const e of events) yield e;
        } finally {
          returned = true;
        }
      }
      return gen();
    },
  };
  return { s, inputs, signals, wasReturned: () => returned };
}
async function readEvents(res: Response): Promise<CheckupEvent[]> {
  const splitter = createLineSplitter();
  const out: CheckupEvent[] = [];
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(...splitter.push(decoder.decode(value, { stream: true })).events);
  }
  out.push(...splitter.flush().events);
  return out;
}

describe("POST /api/checkup", () => {
  const events: CheckupEvent[] = [startEvent(1), { type: "package", row: row() }, doneEvent([row()])];

  it("streams the events as NDJSON", async () => {
    const svc = service(events);
    const res = await createCheckupHandler({ service: svc.s, limiter: allow })(req({ manifest: '{"dependencies":{"a":"1.0.0"}}', filename: "package.json" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(await readEvents(res)).toEqual(events);
    expect(svc.inputs[0]).toEqual({ kind: "manifest", text: '{"dependencies":{"a":"1.0.0"}}', filename: "package.json", includeDev: false });
  });
  it("accepts a GitHub URL and a share-link list, and the dev toggle", async () => {
    const svc = service(events);
    const handle = createCheckupHandler({ service: svc.s, limiter: allow });
    await readEvents(await handle(req({ githubUrl: "https://github.com/acme/app", includeDev: true })));
    await readEvents(await handle(req({ packages: [{ ecosystem: "NPM", name: "a", version: null }] })));
    expect(svc.inputs).toEqual([
      { kind: "github", url: "https://github.com/acme/app", includeDev: true },
      { kind: "packages", packages: [{ ecosystem: "NPM", name: "a", version: null }] },
    ]);
  });
  it("refuses a bad body with INVALID_REQUEST and never starts a scan", async () => {
    const svc = service(events);
    const handle = createCheckupHandler({ service: svc.s, limiter: allow });
    for (const bad of ["{ nope", "[]", {}, { manifest: 1 }, { manifest: "x", githubUrl: "https://github.com/a/b" }, { manifest: "x", extra: true }, { packages: [] }, { packages: [{ ecosystem: "RUBY", name: "a", version: null }] }]) {
      const res = await handle(req(bad));
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect((await res.json()).error.code).toBe("INVALID_REQUEST");
    }
    expect(svc.inputs).toHaveLength(0);
  });
  it("refuses a body over the cap, declared or streamed", async () => {
    const svc = service(events);
    const handle = createCheckupHandler({ service: svc.s, limiter: allow });
    const big = JSON.stringify({ manifest: "a".repeat(MAX_CHECKUP_BODY_BYTES) });
    expect((await handle(req(big))).status).toBe(400);
    expect((await handle(req("{}", { "content-length": String(MAX_CHECKUP_BODY_BYTES + 1) }))).status).toBe(400);
    expect(svc.inputs).toHaveLength(0);
  });
  it("refuses an invalid GitHub URL before the stream starts", async () => {
    const svc = service(events);
    const res = await createCheckupHandler({ service: svc.s, limiter: allow })(req({ githubUrl: "https://example.com/x/y" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_URL");
    expect(svc.inputs).toHaveLength(0);
  });
  it("allows 3 scans a minute per IP, then answers 429 with Retry-After", async () => {
    const svc = service(events);
    const handle = createCheckupHandler({ service: svc.s, limiter: new SlidingWindowRateLimiter(3, 60_000) });
    for (let i = 0; i < 3; i++) expect((await handle(req({ manifest: "x" }))).status).toBe(200);
    const res = await handle(req({ manifest: "x" }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).error.code).toBe("RATE_LIMITED");
  });
  it("aborts the scan when the client goes away", async () => {
    const svc = service(events);
    const ctl = new AbortController();
    const res = await createCheckupHandler({ service: svc.s, limiter: allow })(req({ manifest: "x" }, {}, ctl.signal));
    ctl.abort();
    expect(svc.signals[0]!.aborted).toBe(true);
    await res.body!.cancel();
    expect(svc.wasReturned()).toBe(true);
  });
  it("cancelling the stream stops the scan", async () => {
    const svc = service(events);
    const res = await createCheckupHandler({ service: svc.s, limiter: allow })(req({ manifest: "x" }));
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(svc.signals[0]!.aborted).toBe(true);
    expect(svc.wasReturned()).toBe(true);
  });
  it("a service that throws ends the stream with an error event and logs only the error type", async () => {
    const log = vi.fn();
    const s: CheckupService = {
      scan: () =>
        (async function* () {
          yield startEvent(1);
          throw new TypeError("secret detail");
        })(),
    };
    const res = await createCheckupHandler({ service: s, limiter: allow, log })(req({ manifest: "x" }));
    expect(await readEvents(res)).toEqual([startEvent(1), { type: "error", code: "INTERNAL_ERROR" }]);
    expect(log).toHaveBeenCalledWith("checkup: unexpected TypeError");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret detail");
  });
});
