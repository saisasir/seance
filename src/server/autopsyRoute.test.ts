import { describe, expect, it, vi } from "vitest";
import { NOW, snapshot, validAutopsy } from "../../test/fixtures";
import { autopsySchema } from "@/lib/autopsy";
import { aliveProblems } from "@/lib/autopsyChecks";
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
    // aiAvailable is new in signal-depth.
    expect(Object.keys(body).sort()).toEqual(["aiAvailable", "autopsy", "vitals"]);
    const vitals = vitalSignsSchema.parse(body.vitals);
    expect(vitals.owner).toBe("acme");
    // The fixture is alive, and the canned "Few commits in recent years" cites no number from the vital signs,
    // so code replaces whatBrokeIt with its own list (deprecated-signal-precision). Everything else passes through.
    expect(vitals.status).toBe("alive");
    expect(autopsySchema.parse(body.autopsy)).toEqual({ ...validAutopsy(), whatBrokeIt: aliveProblems(vitals) });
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

  // Was: "returns AI_FAILED with status 502". signal-depth Requirement 5.3: when GitHub answered, the report shows
  // the numbers without the coroner's notes, with the safe reason. It is still not cached.
  it("returns the vital signs without the coroner's notes when the AI fails, and does not cache that report", async () => {
    let calls = 0;
    const { autopsyHandler, github } = setup({
      complete: async () => {
        calls += 1;
        if (calls === 1) throw new AnthropicError("http", 529, "overloaded_error");
        return { text: JSON.stringify(validAutopsy()), stopReason: "end_turn" };
      },
    });
    const first = await autopsyHandler(post("/api/autopsy", URL_OK));
    expect(first.status).toBe(200);
    const body = (await first.json()) as Record<string, unknown>;
    expect(body.autopsy).toBeNull();
    expect(body.aiAvailable).toBe(false);
    expect(body.aiFailure).toEqual({ reason: "QUOTA" });
    expect(vitalSignsSchema.parse(body.vitals).status).toBe("alive");

    const second = (await (await autopsyHandler(post("/api/autopsy", URL_OK))).json()) as Record<string, unknown>;
    expect(second.aiAvailable).toBe(true);
    // The VitalSigns cache saved GitHub the second trip.
    expect(github.fetchSnapshot).toHaveBeenCalledTimes(1);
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
