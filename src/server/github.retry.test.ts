import { describe, expect, it, vi } from "vitest";
import { fakeGitHub, json, kindOf, status } from "../../test/fakeGitHub";
import { repoMeta } from "../../test/fixtures";
import { createGitHubClient, GitHubError } from "./github";
// A short GitHub outage (500, 502, 503 or 504) is tried once more. Found when a report for a busy repository ended on
// "GitHub sent a garbled message" and could not be reproduced a minute later.
const REF = { owner: "acme", repo: "widget" };
const callsTo = (gh: ReturnType<typeof fakeGitHub>, kind: "repo") => gh.calls.filter((c) => kindOf(c.url) === kind).length;
describe("a transient GitHub answer is retried once", () => {
  it.each([500, 502, 503, 504])("a %i on the first try and a good answer on the second gives a report", async (code) => {
    let n = 0;
    const gh = fakeGitHub({ repo: () => (n++ === 0 ? status(code)() : json(repoMeta())()) });
    const snap = await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF);
    expect(snap.repo.full_name).toBeDefined();
    expect(callsTo(gh, "repo")).toBe(2);
  });
  it("gives up after the one retry, with the status, so a lasting outage is still an error", async () => {
    const gh = fakeGitHub({ repo: status(502) });
    const error = await createGitHubClient({ fetch: gh.fetch, retryDelayMs: 0 }).fetchSnapshot(REF).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitHubError);
    expect(error).toMatchObject({ code: "UPSTREAM_ERROR", status: 502 });
    expect(callsTo(gh, "repo")).toBe(2);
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