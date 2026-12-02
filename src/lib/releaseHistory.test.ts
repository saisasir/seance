import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildReleaseReport, MAX_NAME, MAX_TAG_FOR_LINK, releaseReportSchema, releasesPerYear, releaseUrl, RELEASE_LIMIT } from "./releaseHistory";
import type { GitHubReleaseListItem } from "./schemas";

// .kiro/specs/timeline-history, Requirements 1-3 and properties P1, P2, P3, P5, P6.
const NOW = new Date("2026-06-15T12:00:00Z");
const ref = { owner: "acme", repo: "widget" };
const rel = (tag: string, published: string | null, extra: Partial<GitHubReleaseListItem> = {}): GitHubReleaseListItem => ({
  tag_name: tag,
  name: null,
  published_at: published,
  prerelease: false,
  draft: false,
  ...extra,
});

describe("buildReleaseReport", () => {
  it("lists releases newest first, with a link built from owner, repo and the encoded tag", () => {
    const r = buildReleaseReport(ref, [rel("v1.0.0", "2020-01-02T00:00:00Z"), rel("release/2", "2022-03-04T00:00:00Z", { name: "Two" })], NOW);
    expect(r.available).toBe(true);
    expect(r.releases.map((x) => x.tag)).toEqual(["release/2", "v1.0.0"]);
    expect(r.releases[0]?.url).toBe("https://github.com/acme/widget/releases/tag/release%2F2");
    expect(r.releases[0]?.name).toBe("Two");
    expect(releaseReportSchema.safeParse(r).success).toBe(true);
  });
  it("drops drafts, and counts releases with no date or a date in the future as undated", () => {
    const r = buildReleaseReport(
      ref,
      [rel("draft", "2024-01-01T00:00:00Z", { draft: true }), rel("none", null), rel("future", "2027-01-01T00:00:00Z"), rel("ok", "2024-05-01T00:00:00Z")],
      NOW,
    );
    expect(r.releases.map((x) => x.tag)).toEqual(["ok"]);
    expect(r.undated).toBe(2);
  });
  it("says unavailable when GitHub did not answer, and that is not an empty list", () => {
    const failed = buildReleaseReport(ref, null, NOW);
    expect(failed).toMatchObject({ available: false, releases: [], capped: false });
    const empty = buildReleaseReport(ref, [], NOW);
    expect(empty).toMatchObject({ available: true, releases: [] });
  });
  it("marks the list as capped when GitHub returned 100 items, drafts included", () => {
    const full = Array.from({ length: RELEASE_LIMIT }, (_, i) => rel(`v${i}`, "2020-01-01T00:00:00Z", { draft: i === 0 }));
    expect(buildReleaseReport(ref, full, NOW).capped).toBe(true);
    expect(buildReleaseReport(ref, full.slice(1), NOW).capped).toBe(false);
  });
  it("caps the name, and gives no link for a tag too long to link honestly", () => {
    const long = "x".repeat(MAX_TAG_FOR_LINK + 1);
    const r = buildReleaseReport(ref, [rel(long, "2020-01-01T00:00:00Z", { name: "n".repeat(500) })], NOW);
    expect(r.releases[0]?.url).toBeNull();
    expect(r.releases[0]?.name?.length).toBeLessThanOrEqual(MAX_NAME);
    expect(r.releases[0]?.tag.length).toBeLessThanOrEqual(MAX_TAG_FOR_LINK + 1);
  });
  it("accepts a date one day after the report time (a time-zone slip) but not two", () => {
    expect(buildReleaseReport(ref, [rel("a", "2026-06-16T10:00:00Z")], NOW).releases).toHaveLength(1);
    expect(buildReleaseReport(ref, [rel("b", "2026-06-17T00:00:00Z")], NOW).releases).toHaveLength(0);
  });
});

describe("releaseUrl", () => {
  it("encodes the tag and the names", () => {
    expect(releaseUrl("a", "b", "v1 #2?")).toBe("https://github.com/a/b/releases/tag/v1%20%232%3F");
  });
});

describe("releasesPerYear", () => {
  it("counts by UTC year of the release date and fills the quiet years with zero", () => {
    const years = releasesPerYear([{ publishedAt: "2019-12-31T23:59:59Z" }, { publishedAt: "2020-01-01T00:00:00Z" }, { publishedAt: "2022-07-01T00:00:00Z" }]);
    expect(years).toEqual([
      { year: 2019, count: 1 },
      { year: 2020, count: 1 },
      { year: 2021, count: 0 },
      { year: 2022, count: 1 },
    ]);
  });
  it("is empty for no releases", () => {
    expect(releasesPerYear([])).toEqual([]);
  });
});

const iso = fc.integer({ min: Date.UTC(2005, 0, 1), max: NOW.getTime() }).map((t) => new Date(t).toISOString());
const item = fc.record({
  tag_name: fc.string({ minLength: 1, maxLength: 30 }),
  name: fc.option(fc.string({ maxLength: 200 }), { nil: null }),
  published_at: fc.option(fc.oneof(iso, fc.constant("2031-01-01T00:00:00Z")), { nil: null }),
  prerelease: fc.boolean(),
  draft: fc.boolean(),
});

describe("release properties", () => {
  it("P1 P2: sorted newest first, every date is in the input, no draft or undated item, and the per-year counts add up", () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 60 }), (items) => {
        const r = buildReleaseReport(ref, items, NOW);
        const given = new Set(items.filter((i) => !i.draft).map((i) => i.published_at));
        for (const x of r.releases) expect(given.has(x.publishedAt)).toBe(true);
        for (let n = 1; n < r.releases.length; n++) {
          expect(Date.parse(r.releases[n - 1]!.publishedAt)).toBeGreaterThanOrEqual(Date.parse(r.releases[n]!.publishedAt));
        }
        expect(r.releases.every((x) => Date.parse(x.publishedAt) <= NOW.getTime() + 86_400_000)).toBe(true);
        const total = releasesPerYear(r.releases).reduce((s, y) => s + y.count, 0);
        expect(total).toBe(r.releases.length);
        expect(r.releases.length + r.undated).toBe(items.filter((i) => !i.draft).length);
      }),
    );
  });
  it("P3: each release is counted in the UTC year of its own date", () => {
    fc.assert(
      fc.property(fc.array(iso, { minLength: 1, maxLength: 40 }), (dates) => {
        const years = releasesPerYear(dates.map((d) => ({ publishedAt: d })));
        for (const d of dates) {
          const y = new Date(d).getUTCFullYear();
          expect(years.find((x) => x.year === y)!.count).toBe(dates.filter((e) => new Date(e).getUTCFullYear() === y).length);
        }
      }),
    );
  });
  it("P6: every link starts with the repository release path and holds the encoded tag", () => {
    fc.assert(
      fc.property(fc.array(item, { maxLength: 30 }), (items) => {
        for (const x of buildReleaseReport(ref, items, NOW).releases) {
          if (x.url === null) continue;
          expect(x.url).toBe(`https://github.com/acme/widget/releases/tag/${encodeURIComponent(x.tag)}`);
        }
      }),
    );
  });
});
