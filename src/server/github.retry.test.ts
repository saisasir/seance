import { describe, expect, it, vi } from "vitest";
import { fakeGitHub, json, kindOf, status } from "../../test/fakeGitHub";
import { repoMeta } from "../../test/fixtures";
import { createGitHubClient, GitHubError } from "./github";
// A short GitHub outage (500, 502, 503 or 504) is tried again, up to two more times, with a growing wait. Found when a report for a busy repository ended on
// "GitHub sent a garbled message" and could not be reproduced a minute later.
const REF = { owner: "acme", repo: "widget" };
const callsTo = (gh: ReturnType<typeof fakeGitHub>, kind: "repo") => gh.calls.filter((c) => kindOf(c.url) === kind).length;
describe("a transient GitHub answer is retried, up to twice", () => {
  it.each([500, 502, 503, 504])("a %i on the first try and a good answer on the second gives a report", async (code) => {
    let n = 0;
    const gh = fakeGitHub({ repo: () => (n++ === 0 ? status(code)() : json(repoMeta())()) });
    const snap = await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF);
    expect(snap.repo.full_name).toBeDefined();
    expect(callsTo(gh, "repo")).toBe(2);
  });
  it("a second failure is retried too, and a third answer that is good gives a report", async () => {
    let n = 0;
    const gh = fakeGitHub({ repo: () => (n++ < 2 ? status(503)() : json(repoMeta())()) });
    const snap = await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF);
    expect(snap.repo.full_name).toBeDefined();
    expect(callsTo(gh, "repo")).toBe(3);
  });
  it("gives up after the second retry, with the status, so a lasting outage is still an error", async () => {
    const gh = fakeGitHub({ repo: status(502) });
    const error = await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitHubError);
    expect(error).toMatchObject({ code: "UPSTREAM_ERROR", status: 502 });
    expect(callsTo(gh, "repo")).toBe(3);
  });
  it("waits longer before the second retry than before the first", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    try {
      const gh = fakeGitHub({ repo: status(503) });
      const pending = createGitHubClient({ fetch: gh.fetch, retryDelayMs: 300 }).fetchSnapshot(REF).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(0);
      expect(callsTo(gh, "repo")).toBe(1);
      // First wait is 300 ms (base), second is 600 ms (doubled).
      await vi.advanceTimersByTimeAsync(299);
      expect(callsTo(gh, "repo")).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(callsTo(gh, "repo")).toBe(2);
      await vi.advanceTimersByTimeAsync(599);
      expect(callsTo(gh, "repo")).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(callsTo(gh, "repo")).toBe(3);
      await pending;
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });
  it("honours Retry-After up to the cap", async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const gh = fakeGitHub({ repo: () => (n++ === 0 ? new Response(null, { status: 503, headers: { "retry-after": "1" } }) : json(repoMeta())()) });
      const pending = createGitHubClient({ fetch: gh.fetch, retryDelayMs: 300 }).fetchSnapshot(REF);
      await vi.advanceTimersByTimeAsync(900);
      expect(callsTo(gh, "repo")).toBe(1);
      await vi.advanceTimersByTimeAsync(200);
      await pending;
      expect(callsTo(gh, "repo")).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([401, 404, 403, 429])("does not retry a %i", async (code) => {
    const gh = fakeGitHub({ repo: status(code) });
    await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF).catch((e: unknown) => e);
    expect(callsTo(gh, "repo")).toBe(1);
  });
  it("waits before the retry", async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const gh = fakeGitHub({ repo: () => (n++ === 0 ? status(503)() : json(repoMeta())()) });
      const pending = createGitHubClient({ fetch: gh.fetch, retryDelayMs: 300 }).fetchSnapshot(REF);
      await vi.advanceTimersByTimeAsync(100);
      expect(callsTo(gh, "repo")).toBe(1);
      await vi.advanceTimersByTimeAsync(300);
      await pending;
      expect(callsTo(gh, "repo")).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("one time limit covers every try (reliability-retry, Requirement 2.3)", () => {
  it("sends all three tries of a request with the same abort signal, so retries cannot stretch the 10 seconds", async () => {
    const gh = fakeGitHub({ repo: status(503) });
    await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF).catch((e: unknown) => e);
    const signals = gh.calls.filter((c) => kindOf(c.url) === "repo").map((c) => c.init.signal);
    expect(signals).toHaveLength(3);
    expect(signals.every((s) => s !== undefined && s === signals[0])).toBe(true);
  });
});