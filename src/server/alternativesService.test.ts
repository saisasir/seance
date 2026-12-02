import { describe, expect, it, vi } from "vitest";
import { alternativesReportSchema, type AlternativesReport, type AltRaw } from "@/lib/alternativesCompare";
import type { Report, ReportAutopsy } from "@/lib/report";
import { parseRepoUrl, repoKey } from "@/lib/repoUrl";
import { TtlCache } from "@/lib/ttlCache";
import { daysAgo, NOW, reportFixture } from "../../test/fixtures";
import { createAlternativesService } from "./alternativesService";

// .kiro/specs/alternatives-comparison, Requirement 1.
const URL = "https://github.com/acme/widget";
const key = (() => {
  const p = parseRepoUrl(URL);
  if (!p.ok) throw new Error("bad fixture url");
  return repoKey(p.value);
})();

const repoBody = {
  full_name: "new/thing",
  stargazers_count: 9000,
  forks_count: 300,
  open_issues_count: 40,
  archived: false,
  license: { spdx_id: "MIT", name: "MIT License" },
  language: "TypeScript",
  pushed_at: daysAgo(20),
};
const okAlt: Pick<AltRaw, "repo" | "release"> = { repo: repoBody, release: { kind: "ok", value: { published_at: daysAgo(60), tag_name: "v2" } } };
const failedAlt: Pick<AltRaw, "repo" | "release"> = { repo: null, release: { kind: "unavailable" } };

const alts = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ name: `Alt ${i + 1}`, oneLiner: `Does thing ${i + 1}.`, verified: true, url: `https://github.com/org${i + 1}/alt${i + 1}` }));

const setup = (modernAlternatives: ReportAutopsy["modernAlternatives"], answers: Pick<AltRaw, "repo" | "release">[] = []) => {
  const reports = new TtlCache<Report>(600_000, 10);
  reports.set(key, reportFixture({}, { modernAlternatives }));
  const fetchAlternative = vi.fn(async (ref: { owner: string; repo: string }) => {
    const n = fetchAlternative.mock.calls.length - 1;
    void ref;
    return answers[n] ?? okAlt;
  });
  const cache = new TtlCache<AlternativesReport>(600_000, 10);
  const log = vi.fn<(m: string) => void>();
  const service = createAlternativesService({ reports, github: { fetchAlternative }, cache, now: () => NOW, log });
  return { service, reports, fetchAlternative, cache, log };
};

describe("alternatives service", () => {
  it("answers not-ready, with no GitHub call, when the report is not cached", async () => {
    const { fetchAlternative } = setup(alts(2));
    const empty = new TtlCache<Report>(600_000, 10);
    const s = createAlternativesService({ reports: empty, github: { fetchAlternative }, cache: new TtlCache(600_000, 10), now: () => NOW });
    const res = await s.getAlternatives(URL);
    expect(res).toEqual({ ok: true, value: { state: "not-ready" } });
    expect(fetchAlternative).not.toHaveBeenCalled();
  });

  it("rejects a bad URL without any call", async () => {
    const { service, fetchAlternative } = setup(alts(1));
    const res = await service.getAlternatives("https://example.com/x/y");
    expect(res.ok).toBe(false);
    expect(fetchAlternative).not.toHaveBeenCalled();
  });

  it("compares only verified alternatives with a GitHub address, using the slug from the address", async () => {
    const list = [
      ...alts(1),
      { name: "Unverified", oneLiner: "Search was down.", verified: false, url: null },
    ];
    const { service, fetchAlternative } = setup(list);
    const res = await service.getAlternatives(URL);
    expect(res.ok).toBe(true);
    expect(fetchAlternative.mock.calls.map((c) => c[0])).toEqual([{ owner: "org1", repo: "alt1" }]);
    if (res.ok && res.value.state === "ready") {
      expect(res.value.rows).toHaveLength(1);
      expect(res.value.rows[0]).toMatchObject({ name: "Alt 1", slug: "org1/alt1", url: "https://github.com/org1/alt1" });
      expect(alternativesReportSchema.safeParse(res.value).success).toBe(true);
    }
  });

  it("compares at most 3 alternatives and says how many were left out", async () => {
    const { fetchAlternative } = setup(alts(3));
    // The report schema allows 3. Put a fourth into the cached report directly, to test the service's own cap.
    const four = alts(4);
    const reports = new TtlCache<Report>(600_000, 10);
    reports.set(key, { ...reportFixture({}, {}), autopsy: { ...reportFixture({}, {}).autopsy!, modernAlternatives: four } });
    const s = createAlternativesService({ reports, github: { fetchAlternative }, cache: new TtlCache(600_000, 10), now: () => NOW });
    const res = await s.getAlternatives(URL);
    expect(fetchAlternative).toHaveBeenCalledTimes(3);
    if (res.ok && res.value.state === "ready") {
      expect(res.value.rows).toHaveLength(3);
      expect(res.value.omitted).toBe(1);
    } else throw new Error("expected a ready report");
  });

  it("caches a complete answer for the same alternatives", async () => {
    const { service, fetchAlternative, cache } = setup(alts(2));
    await service.getAlternatives(URL);
    await service.getAlternatives(URL);
    expect(fetchAlternative).toHaveBeenCalledTimes(2);
    expect(cache.size).toBe(1);
  });

  it("does not cache an answer that has an unavailable alternative", async () => {
    const { service, fetchAlternative, cache } = setup(alts(2), [okAlt, failedAlt]);
    const first = await service.getAlternatives(URL);
    expect(cache.size).toBe(0);
    if (first.ok && first.value.state === "ready") {
      expect(first.value.complete).toBe(false);
      expect(first.value.rows.map((r) => r.status)).toEqual(["ok", "unavailable"]);
    } else throw new Error("expected a ready report");
    await service.getAlternatives(URL);
    expect(fetchAlternative.mock.calls.length).toBeGreaterThan(2);
  });

  it("does not cache an answer whose release request failed", async () => {
    const { service, cache } = setup(alts(1), [{ repo: repoBody, release: { kind: "unavailable" } }]);
    await service.getAlternatives(URL);
    expect(cache.size).toBe(0);
  });

  it("takes the original's facts from the cached report and never starts an autopsy", async () => {
    const { service } = setup(alts(1));
    const res = await service.getAlternatives(URL);
    if (res.ok && res.value.state === "ready") {
      expect(res.value.original.stars).toBeTypeOf("number");
      expect(res.value.checkedAt).toBe(NOW.toISOString());
    } else throw new Error("expected a ready report");
  });

  it("gives a ready report with no rows when the AI step failed and there is no autopsy", async () => {
    const reports = new TtlCache<Report>(600_000, 10);
    reports.set(key, { ...reportFixture({}, {}), autopsy: null, aiAvailable: false, aiFailure: { reason: "QUOTA" } });
    const fetchAlternative = vi.fn();
    const s = createAlternativesService({ reports, github: { fetchAlternative }, cache: new TtlCache(600_000, 10), now: () => NOW });
    const res = await s.getAlternatives(URL);
    expect(fetchAlternative).not.toHaveBeenCalled();
    if (res.ok && res.value.state === "ready") expect(res.value.rows).toEqual([]);
    else throw new Error("expected a ready report");
  });
});

describe("alternatives service: example graves served from their saved copy", () => {
  const savedOnly = (modernAlternatives: ReportAutopsy["modernAlternatives"]) => {
    const saved = reportFixture({}, { modernAlternatives });
    const fetchAlternative = vi.fn(async () => okAlt);
    const service = createAlternativesService({
      reports: new TtlCache<Report>(600_000, 10),
      saved: { get: (k: string) => (k === key ? saved : null) },
      github: { fetchAlternative },
      cache: new TtlCache<AlternativesReport>(600_000, 10),
      now: () => NOW,
      log: vi.fn(),
    });
    return { service, fetchAlternative };
  };
  it("compares the alternatives of the saved copy when the report is not cached, with no AI and no autopsy", async () => {
    const { service, fetchAlternative } = savedOnly(alts(2));
    const r = await service.getAlternatives(URL);
    expect(r.ok && r.value).toMatchObject({ state: "ready" });
    expect(r.ok && r.value.state === "ready" && r.value.rows).toHaveLength(2);
    expect(fetchAlternative).toHaveBeenCalledTimes(2);
  });
  it("still answers not-ready for a repository that has neither a cached report nor a saved copy", async () => {
    const { service, fetchAlternative } = savedOnly(alts(2));
    const other = await service.getAlternatives("https://github.com/someone/else");
    expect(other.ok && other.value).toMatchObject({ state: "not-ready" });
    expect(fetchAlternative).not.toHaveBeenCalled();
  });
  it("prefers the cached live report over the saved copy", async () => {
    const reports = new TtlCache<Report>(600_000, 10);
    reports.set(key, reportFixture({}, { modernAlternatives: alts(1) }));
    const fetchAlternative = vi.fn(async () => okAlt);
    const service = createAlternativesService({
      reports,
      saved: { get: () => reportFixture({}, { modernAlternatives: alts(3) }) },
      github: { fetchAlternative },
      cache: new TtlCache<AlternativesReport>(600_000, 10),
      now: () => NOW,
      log: vi.fn(),
    });
    const r = await service.getAlternatives(URL);
    expect(r.ok && r.value.state === "ready" && r.value.rows).toHaveLength(1);
  });
});