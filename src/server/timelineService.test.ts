import { describe, expect, it, vi } from "vitest";
import { NOW } from "../../test/fixtures";
import { fakeGitHub, json, status, type Reply } from "../../test/fakeGitHub";
import { releaseReportSchema, type ReleaseReport } from "@/lib/releaseHistory";
import type { VitalSigns } from "@/lib/schemas";
import { TtlCache } from "@/lib/ttlCache";
import { createGitHubClient, type FetchFn } from "./github";
import { createTimelineService } from "./timelineService";
import { createVitalsService } from "./vitalsService";

// .kiro/specs/timeline-history, Requirements 1 and 2. The fake GitHub never touches the network.
const URL_IN = "https://github.com/acme/widget";
const release = (tag: string, published: string | null, extra: Record<string, unknown> = {}) => ({
  tag_name: tag,
  name: `Name ${tag}`,
  published_at: published,
  prerelease: false,
  draft: false,
  html_url: "https://evil.example/not-used",
  body: "long text",
  ...extra,
});

/** The fake answers `/releases` (the list) with `list`. The snapshot's `/releases/latest` keeps its own answer. */
function setup(list: Reply) {
  const gh = fakeGitHub();
  const urls: string[] = [];
  const fetch: FetchFn = (url, init) => {
    urls.push(url);
    const path = new URL(url).pathname;
    return path.endsWith("/releases") ? Promise.resolve(list()) : gh.fetch(url, init);
  };
  const log = vi.fn<(m: string) => void>();
  const github = createGitHubClient({ fetch, log, retryDelayMs: 0 });
  const vitals = createVitalsService({ github, cache: new TtlCache<VitalSigns>(600_000, 50), now: () => NOW, log });
  const service = createTimelineService({ vitals, github, cache: new TtlCache<ReleaseReport>(600_000, 50), now: () => NOW, log });
  const listCalls = () => urls.filter((u) => new URL(u).pathname.endsWith("/releases"));
  return { service, log, listCalls };
}

describe("timelineService", () => {
  it("asks for the release list once, validates it, drops drafts and builds the links itself", async () => {
    const { service, listCalls } = setup(
      json([release("v2", "2025-01-01T00:00:00Z"), release("v1", "2023-01-01T00:00:00Z"), release("d", null, { draft: true })]),
    );
    const r = await service.getTimeline(URL_IN);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(releaseReportSchema.safeParse(r.value).success).toBe(true);
    expect(r.value.releases.map((x) => x.tag)).toEqual(["v2", "v1"]);
    expect(r.value.releases[0]?.url).toBe("https://github.com/acme/widget/releases/tag/v2");
    expect(JSON.stringify(r.value)).not.toContain("evil.example");
    expect(listCalls()).toHaveLength(1);
    expect(new URL(listCalls()[0]!).search).toBe("?per_page=100");
  });
  it("fails soft: GitHub errors give an unavailable section, one safe log line, and no cache", async () => {
    const { service, log, listCalls } = setup(status(500));
    const first = await service.getTimeline(URL_IN);
    expect(first.ok && first.value).toMatchObject({ available: false, releases: [] });
    expect(log.mock.calls.map((c) => c[0]).join("\n")).toContain("github: releases unavailable code=UPSTREAM_ERROR status=500");
    // The client may retry a 500 itself, so compare the count before and after the second request.
    const afterFirst = listCalls().length;
    await service.getTimeline(URL_IN);
    expect(listCalls().length).toBeGreaterThan(afterFirst);
  });
  it("treats a body that does not match the schema as unavailable, not as an empty list", async () => {
    const { service } = setup(json({ message: "surprise" }));
    const r = await service.getTimeline(URL_IN);
    expect(r.ok && r.value.available).toBe(false);
  });
  it("answers an empty list as available with no releases, and caches it", async () => {
    const { service, listCalls } = setup(json([]));
    const a = await service.getTimeline(URL_IN);
    expect(a.ok && a.value).toMatchObject({ available: true, releases: [], capped: false });
    await service.getTimeline(URL_IN);
    expect(listCalls()).toHaveLength(1);
  });
  it("marks a full page of 100 as capped", async () => {
    const many = Array.from({ length: 100 }, (_, i) => release(`v${i}`, "2024-01-01T00:00:00Z"));
    const { service } = setup(json(many));
    const r = await service.getTimeline(URL_IN);
    expect(r.ok && r.value.capped).toBe(true);
  });
  it("rejects a bad URL without calling GitHub", async () => {
    const { service, listCalls } = setup(json([]));
    const r = await service.getTimeline("https://example.com/a/b");
    expect(r.ok).toBe(false);
    expect(listCalls()).toHaveLength(0);
  });
});

describe("timelineService: each way GitHub can fail the release call", () => {
  it.each([403, 404, 429, 502])("a %i gives an unavailable section, never 'no releases found', and is not cached", async (code) => {
    const { service, log, listCalls } = setup(status(code));
    const first = await service.getTimeline(URL_IN);
    expect(first.ok && first.value).toMatchObject({ available: false, releases: [] });
    expect(log.mock.calls.map((c) => String(c[0])).join("\n")).toContain("github: releases unavailable");
    const afterFirst = listCalls().length;
    await service.getTimeline(URL_IN);
    expect(listCalls().length).toBeGreaterThan(afterFirst);
  });
  it("a dropped connection gives an unavailable section and does not end the request", async () => {
    const { service } = setup((() => Promise.reject(new TypeError("fetch failed"))) as unknown as Reply);
    const r = await service.getTimeline(URL_IN);
    expect(r.ok && r.value).toMatchObject({ available: false, releases: [] });
  });
  it("a timeout gives an unavailable section", async () => {
    const { service } = setup((() => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"))) as unknown as Reply);
    const r = await service.getTimeline(URL_IN);
    expect(r.ok && r.value).toMatchObject({ available: false, releases: [] });
  });
  it("logs no response body", async () => {
    const { service, log } = setup(() => new Response("secret body text", { status: 500 }));
    await service.getTimeline(URL_IN);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret body text");
  });
});