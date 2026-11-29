import { describe, expect, it, vi } from "vitest";
import { NOW, snapshot, validAutopsy } from "../../test/fixtures";
import { autopsySchema } from "@/lib/autopsy";
import { SlidingWindowRateLimiter } from "@/lib/rateLimit";
import { vitalSignsSchema, type VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createAlternativesVerifier } from "./alternativesVerifier";
import { AnthropicError, type AnthropicClient } from "./anthropic";
import { createAutopsyGenerator, createAutopsyService, type AutopsyReport } from "./autopsyService";
import { GitHubError, type GitHubClient } from "./github";
import { createUrlRouteHandler } from "./routeHandler";
import { createVitalsHandler } from "./vitalsHandler";
import { createVitalsService } from "./vitalsService";

const TEN_MINUTES = 10 * 60 * 1000;

function setup(opts: { fetchSnapshot?: GitHubClient["fetchSnapshot"]; complete?: AnthropicClient["complete"] } = {}) {
  let t = NOW.getTime();
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const log = vi.fn<(message: string) => void>();
  const github = { fetchSnapshot: vi.fn(opts.fetchSnapshot ?? (async () => snapshot())) };
  const ai = {
    complete: vi.fn(opts.complete ?? (async () => ({ text: JSON.stringify(validAutopsy()), stopReason: "end_turn" }))),
  };

  const vitals = createVitalsService({
    github,
    cache: new TtlCache<VitalSigns>(TEN_MINUTES, 500, clock.now),
    now: () => new Date(clock.now()),
    log,
  });
  const autopsy = createAutopsyService({
    vitals,
    generator: createAutopsyGenerator({ client: ai, log }),
    alternatives: createAlternativesVerifier({ github: { searchRepositories: async () => [] }, log }),
    cache: new TtlCache<AutopsyReport>(TEN_MINUTES, 500, clock.now),
    log,
  });
  const limiter = new SlidingWindowRateLimiter(10, 60_000, clock.now);

  return {
    autopsyHandler: createUrlRouteHandler({ name: "autopsy", run: (url) => autopsy.getAutopsy(url), limiter, log }),
    vitalsHandler: createVitalsHandler({ service: vitals, limiter, log }),
    github,
    ai,
    clock,
  };
}

const post = (path: string, body: unknown, ip = "203.0.113.9") =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
    body: JSON.stringify(body),
  });

const URL_OK = { url: "https://github.com/acme/widget" };

describe("POST /api/autopsy", () => {
  it("returns { vitals, autopsy }, both valid", async () => {
    const { autopsyHandler } = setup();
    const res = await autopsyHandler(post("/api/autopsy", URL_OK));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { vitals: unknown; autopsy: unknown };
    expect(Object.keys(body).sort()).toEqual(["autopsy", "vitals"]);
    expect(vitalSignsSchema.parse(body.vitals).owner).toBe("acme");
    expect(autopsySchema.parse(body.autopsy)).toEqual(validAutopsy());
  });

  it("caches the report for 10 minutes per repo, ignoring case", async () => {
    const { autopsyHandler, github, ai, clock } = setup();
    await autopsyHandler(post("/api/autopsy", URL_OK));
    await autopsyHandler(post("/api/autopsy", { url: "https://github.com/ACME/widget/" }));
    expect(ai.complete).toHaveBeenCalledTimes(1);
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(1);

    clock.advance(TEN_MINUTES);
    await autopsyHandler(post("/api/autopsy", URL_OK, "198.51.100.3"));
    expect(ai.complete).toHaveBeenCalledTimes(2);
  });

  it("reuses VitalSigns cached by /api/vitals", async () => {
    const { autopsyHandler, vitalsHandler, github } = setup();
    expect((await vitalsHandler(post("/api/vitals", URL_OK))).status).toBe(200);
    expect((await autopsyHandler(post("/api/autopsy", URL_OK))).status).toBe(200);
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(1);
  });

  it("passes core engine errors through without calling the AI", async () => {
    const { autopsyHandler, ai } = setup({
      fetchSnapshot: async () => {
        throw new GitHubError("REPO_NOT_FOUND", 404);
      },
    });
    const res = await autopsyHandler(post("/api/autopsy", URL_OK));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "REPO_NOT_FOUND", message: "No body found at that address. Check the URL and try again." },
    });
    expect(ai.complete).not.toHaveBeenCalled();
  });

  it("rejects bad URLs before doing any work", async () => {
    const { autopsyHandler, github, ai } = setup();
    const res = await autopsyHandler(post("/api/autopsy", { url: "https://gitlab.com/a/b" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("INVALID_URL");
    expect(github.fetchSnapshot).not.toHaveBeenCalled();
    expect(ai.complete).not.toHaveBeenCalled();
  });

  it("returns AI_FAILED with status 502 and does not cache the failure", async () => {
    let calls = 0;
    const { autopsyHandler } = setup({
      complete: async () => {
        calls += 1;
        if (calls === 1) throw new AnthropicError("http", 529, "overloaded_error");
        return { text: JSON.stringify(validAutopsy()), stopReason: "end_turn" };
      },
    });
    const failed = await autopsyHandler(post("/api/autopsy", URL_OK));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({
      error: { code: "AI_FAILED", message: "The coroner's notes came back unreadable. Try again in a minute." },
    });
    expect((await autopsyHandler(post("/api/autopsy", URL_OK))).status).toBe(200);
  });

  it("shares one rate limit with /api/vitals", async () => {
    const { autopsyHandler, vitalsHandler } = setup();
    for (let i = 0; i < 5; i++) {
      expect((await vitalsHandler(post("/api/vitals", URL_OK))).status).toBe(200);
      expect((await autopsyHandler(post("/api/autopsy", URL_OK))).status).toBe(200);
    }
    const limited = await autopsyHandler(post("/api/autopsy", URL_OK));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(((await limited.json()) as { error: { code: string } }).error.code).toBe("RATE_LIMITED");
    expect((await vitalsHandler(post("/api/vitals", URL_OK))).status).toBe(429);
  });
});
