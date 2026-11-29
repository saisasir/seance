import { describe, expect, it, vi } from "vitest";
import { NOW, snapshot } from "../../test/fixtures";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { vitalSignsSchema, type VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { GitHubError, type GitHubClient } from "./github";
import { clientIp, createVitalsHandler } from "./vitalsHandler";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;

function setup(fetchSnapshot: GitHubClient["fetchSnapshot"] = async () => snapshot()) {
  let t = NOW.getTime();
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const github = { fetchSnapshot: vi.fn(fetchSnapshot) };
  const log = vi.fn<(message: string) => void>();
  const service = createVitalsService({
    github,
    cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500, clock.now),
    now: () => new Date(clock.now()),
    log,
  });
  const handler = createVitalsHandler({
    service,
    limiter: new SlidingWindowRateLimiter(10, 60_000, clock.now),
    log,
  });
  return { handler, github, clock, log };
}

const post = (body: unknown, ip = "203.0.113.7") =>
  new Request("http://localhost/api/vitals", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const URL_OK = { url: "https://github.com/acme/widget" };

async function errorOf(res: Response) {
  const body = (await res.json()) as { error: { code: string; message: string } };
  expect(Object.keys(body)).toEqual(["error"]);
  expect(Object.keys(body.error).sort()).toEqual(["code", "message"]);
  return body.error;
}

describe("POST /api/vitals", () => {
  it("returns validated VitalSigns", async () => {
    const { handler } = setup();
    const res = await handler(post(URL_OK));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = vitalSignsSchema.parse(await res.json());
    expect(body.owner).toBe("acme");
    // Was 75. signal-depth's seven-part score gives the same fixture 72 (see vitals.test.ts for the parts).
    expect(body.revival.score).toBe(72);
  });

  it.each([
    ["not JSON", "{oops"],
    ["missing url", { link: "x" }],
    ["url is not a string", { url: 42 }],
    ["empty body", ""],
  ])("rejects %s with INVALID_REQUEST", async (_name, body) => {
    const { handler, github } = setup();
    const res = await handler(post(body));
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("INVALID_REQUEST");
    expect(github.fetchSnapshot).not.toHaveBeenCalled();
  });

  it("rejects a non-GitHub URL with a coroner message", async () => {
    const { handler } = setup();
    const res = await handler(post({ url: "https://gitlab.com/a/b" }));
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toEqual({
      code: "INVALID_URL",
      message: "We only perform autopsies on GitHub. Paste a link like https://github.com/owner/repo.",
    });
  });

  it.each([
    ["REPO_NOT_FOUND", 404, 404, "No body found at that address. Check the URL and try again."],
    ["GITHUB_RATE_LIMITED", 403, 503, "GitHub's records office has shut its doors for now. Wait a few minutes and try again."],
    ["NETWORK_ERROR", null, 502, "The line to GitHub's graveyard went dead. Try again in a moment."],
    ["UPSTREAM_ERROR", 500, 502, "GitHub sent back a garbled message from beyond. Try again in a few minutes."],
  ] as const)("maps GitHub %s to HTTP %s", async (code, ghStatus, httpStatus, message) => {
    const { handler } = setup(async () => {
      throw new GitHubError(code, ghStatus);
    });
    const res = await handler(post(URL_OK));
    expect(res.status).toBe(httpStatus);
    expect(await errorOf(res)).toEqual({ code, message });
  });

  it("returns INTERNAL_ERROR for unexpected failures and logs only the error type", async () => {
    const { handler, log } = setup(async () => {
      throw new RangeError("boom with private detail");
    });
    const res = await handler(post(URL_OK));
    expect(res.status).toBe(500);
    const error = await errorOf(res);
    expect(error.code).toBe("INTERNAL_ERROR");
    expect(error.message).not.toContain("boom");
    expect(log).toHaveBeenCalledWith("vitals: unexpected RangeError");
  });
});

describe("rate limiting", () => {
  it("allows 10 requests per minute per IP, then returns 429 with Retry-After", async () => {
    const { handler, clock } = setup();
    for (let i = 0; i < 10; i++) expect((await handler(post({ url: "bad" }))).status).toBe(400);

    const limited = await handler(post(URL_OK));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(await errorOf(limited)).toEqual({
      code: "RATE_LIMITED",
      message: "The spirits are overwhelmed. Wait a minute and ring again.",
    });

    expect((await handler(post(URL_OK, "198.51.100.1"))).status).toBe(200);
    clock.advance(60_000);
    expect((await handler(post(URL_OK))).status).toBe(200);
  });

  it("reads the client IP from proxy headers", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("caching", () => {
  it("serves repeats from cache for 10 minutes, ignoring case", async () => {
    const { handler, github, clock } = setup();
    await handler(post(URL_OK));
    await handler(post({ url: "https://github.com/ACME/Widget.git" }));
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(1);

    clock.advance(TEN_MINUTES - 1);
    await handler(post(URL_OK, "198.51.100.2"));
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(1);

    clock.advance(1);
    await handler(post(URL_OK, "198.51.100.2"));
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(2);
  });

  it("does not cache failures", async () => {
    let calls = 0;
    const { handler } = setup(async () => {
      calls += 1;
      if (calls === 1) throw new GitHubError("NETWORK_ERROR", null);
      return snapshot();
    });
    expect((await handler(post(URL_OK))).status).toBe(502);
    expect((await handler(post(URL_OK))).status).toBe(200);
  });
});
