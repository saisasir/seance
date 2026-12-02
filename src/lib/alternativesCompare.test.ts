import { describe, expect, it } from "vitest";
import { daysAgo, NOW } from "../../test/fixtures";
import {
  agoText,
  alternativesReportSchema,
  buildAlternativesCompare,
  originalFactsOf,
  slugFromUrl,
  type AltRaw,
  type OriginalFacts,
} from "./alternativesCompare";
import type { GitHubAlternativeRepo } from "./schemas";

// Requirements 3 and 4 of .kiro/specs/alternatives-comparison.

const MIT = { spdx_id: "MIT", name: "MIT License" };
const original = (o: Partial<OriginalFacts> = {}): OriginalFacts => ({
  pushedAt: daysAgo(900),
  stars: 5000,
  archived: false,
  license: { spdxId: "MIT", name: "MIT License" },
  lastReleaseDate: daysAgo(1000),
  ...o,
});
const repo = (o: Partial<GitHubAlternativeRepo> = {}): GitHubAlternativeRepo => ({
  full_name: "new/thing",
  stargazers_count: 9000,
  forks_count: 300,
  open_issues_count: 40,
  archived: false,
  license: MIT,
  language: "TypeScript",
  pushed_at: daysAgo(20),
  ...o,
});
const alt = (o: Partial<AltRaw> = {}): AltRaw => ({
  slug: "new/thing",
  name: "Thing",
  repo: repo(),
  release: { kind: "ok", value: { published_at: daysAgo(60), tag_name: "v2.1.0" } },
  ...o,
});
const rowOf = (a: AltRaw, o: OriginalFacts = original()) => {
  const report = buildAlternativesCompare({ original: o, alternatives: [a] }, NOW);
  const row = report.rows[0];
  if (!row || row.status !== "ok") throw new Error("expected an ok row");
  return row;
};
const ids = (list: { id: string }[]) => list.map((r) => r.id);

describe("agoText", () => {
  it("says months, and years from 24 months", () => {
    expect(agoText(daysAgo(3), NOW)).toBe("less than a month ago");
    expect(agoText(daysAgo(31), NOW)).toBe("1 month ago");
    expect(agoText(daysAgo(190), NOW)).toBe("6 months ago");
    expect(agoText(daysAgo(800), NOW)).toBe("2 years ago");
  });
  it("never goes negative for a date in the future", () => {
    expect(agoText(new Date(NOW.getTime() + 86_400_000 * 5).toISOString(), NOW)).toBe("less than a month ago");
  });
});

describe("slugFromUrl", () => {
  it("accepts only a GitHub repository address", () => {
    expect(slugFromUrl("https://github.com/new/thing")).toBe("new/thing");
    expect(slugFromUrl("https://evil.example/new/thing")).toBeNull();
    expect(slugFromUrl("https://github.com/new/thing/issues")).toBeNull();
    expect(slugFromUrl(null)).toBeNull();
  });
});

describe("originalFactsOf", () => {
  it("reads the facts from vital signs", () => {
    const o = originalFactsOf({
      metadata: { stars: 12, pushedAt: daysAgo(5), license: { spdxId: "ISC", name: "ISC License" } },
      archived: true,
      lastReleaseDate: null,
    });
    expect(o).toEqual({ pushedAt: daysAgo(5), stars: 12, archived: true, license: { spdxId: "ISC", name: "ISC License" }, lastReleaseDate: null });
  });
});

describe("rows", () => {
  it("shows the facts, with dates and months ago", () => {
    const row = rowOf(alt());
    expect(row).toMatchObject({
      name: "Thing",
      slug: "new/thing",
      url: "https://github.com/new/thing",
      stars: 9000,
      forks: 300,
      openIssues: 40,
      archived: false,
      language: "TypeScript",
      lastPush: { date: daysAgo(20), ago: "less than a month ago" },
      release: { state: "found", date: daysAgo(60), tag: "v2.1.0", ago: "1 month ago" },
      license: { state: "found", name: "MIT License", spdxId: "MIT" },
    });
  });

  it("shows unknown for a push date, language and release date GitHub did not give", () => {
    const row = rowOf(alt({ repo: repo({ pushed_at: null, language: null }), release: { kind: "ok", value: { published_at: null, tag_name: null } } }));
    expect(row.lastPush).toEqual({ date: null, ago: null });
    expect(row.language).toBeNull();
    expect(row.release).toEqual({ state: "found", date: null, tag: null, ago: null });
    expect(row.vsOriginal.activity).toBe("unknown");
  });

  it("says no release only when GitHub answered 404, and unknown when the request failed", () => {
    expect(rowOf(alt({ release: { kind: "none" } })).release.state).toBe("none");
    const failed = rowOf(alt({ release: { kind: "unavailable" } }));
    expect(failed.release.state).toBe("unknown");
    expect(ids(failed.notSuit)).not.toContain("no-release");
  });

  it("makes an unavailable row with a next step and no facts when the repository did not answer", () => {
    const report = buildAlternativesCompare({ original: original(), alternatives: [alt({ repo: null, release: { kind: "unavailable" } })] }, NOW);
    const row = report.rows[0];
    expect(row?.status).toBe("unavailable");
    expect(row).toMatchObject({ name: "Thing", url: "https://github.com/new/thing" });
    expect(JSON.stringify(row)).toMatch(/reload|open it on GitHub/i);
    expect(row).not.toHaveProperty("stars");
    expect(report.complete).toBe(false);
  });

  it("is complete only when every request answered", () => {
    expect(buildAlternativesCompare({ original: original(), alternatives: [alt()] }, NOW).complete).toBe(true);
    expect(buildAlternativesCompare({ original: original(), alternatives: [alt({ release: { kind: "unavailable" } })] }, NOW).complete).toBe(false);
    expect(buildAlternativesCompare({ original: original(), alternatives: [alt({ release: { kind: "none" } })] }, NOW).complete).toBe(true);
  });

  it("passes the report schema and carries the omitted count", () => {
    const report = buildAlternativesCompare({ original: original(), alternatives: [alt(), alt({ repo: null })], omitted: 2 }, NOW);
    expect(report.omitted).toBe(2);
    expect(alternativesReportSchema.safeParse(report).success).toBe(true);
  });
});

describe("comparison with the original", () => {
  it("compares activity by last push, with a 30 day margin", () => {
    expect(rowOf(alt(), original({ pushedAt: daysAgo(900) })).vsOriginal.activity).toBe("more-active");
    expect(rowOf(alt({ repo: repo({ pushed_at: daysAgo(900) }) }), original({ pushedAt: daysAgo(20) })).vsOriginal.activity).toBe("less-active");
    expect(rowOf(alt({ repo: repo({ pushed_at: daysAgo(100) }) }), original({ pushedAt: daysAgo(120) })).vsOriginal.activity).toBe("similar");
    expect(rowOf(alt(), original({ pushedAt: null })).vsOriginal.activity).toBe("unknown");
  });

  it("compares licences: same, different, and unknown when neither has one", () => {
    expect(rowOf(alt()).vsOriginal.license).toBe("same");
    expect(rowOf(alt({ repo: repo({ license: { spdx_id: "GPL-3.0", name: "GNU GPL v3.0" } }) })).vsOriginal.license).toBe("different");
    expect(rowOf(alt({ repo: repo({ license: null }) })).vsOriginal.license).toBe("different");
    expect(rowOf(alt({ repo: repo({ license: null }) }), original({ license: null })).vsOriginal.license).toBe("unknown");
  });

  it("compares by name when an SPDX id is missing or NOASSERTION", () => {
    const other = { spdx_id: "NOASSERTION", name: "Other" };
    expect(rowOf(alt({ repo: repo({ license: other }) }), original({ license: { spdxId: "NOASSERTION", name: "Other" } })).vsOriginal.license).toBe("same");
    expect(rowOf(alt({ repo: repo({ license: other }) }), original({ license: { spdxId: "NOASSERTION", name: "Another" } })).vsOriginal.license).toBe("different");
  });
});

describe("why it may suit you, and why it may not", () => {
  it("lists suit rules from the data", () => {
    const row = rowOf(alt());
    expect(ids(row.suits)).toEqual(["recent-push", "more-active", "recent-release", "same-licence", "more-stars"]);
    expect(row.notSuit).toEqual([]);
    for (const r of row.suits) expect(r.text).toMatch(/^GitHub (shows|lists)/);
  });

  it("lists not-suit rules from the data", () => {
    const row = rowOf(
      alt({
        repo: repo({ archived: true, pushed_at: daysAgo(800), stargazers_count: 10, license: { spdx_id: "GPL-3.0", name: "GNU GPL v3.0" } }),
        release: { kind: "none" },
      }),
      original({ pushedAt: daysAgo(20) }),
    );
    expect(ids(row.notSuit)).toEqual(["archived", "stale-push", "no-release", "licence-differs", "fewer-stars", "less-active"]);
    expect(row.suits).toEqual([]);
    for (const r of row.notSuit) expect(r.text).toMatch(/^GitHub (shows|lists|detects)/);
  });

  it("says no licence when GitHub detects none", () => {
    const row = rowOf(alt({ repo: repo({ license: null }) }));
    expect(ids(row.notSuit)).toContain("no-licence");
    expect(ids(row.notSuit)).toContain("licence-differs");
  });

  it("never lists an activity rule for an archived alternative under may suit you", () => {
    const row = rowOf(alt({ repo: repo({ archived: true }) }));
    expect(row.archived).toBe(true);
    for (const id of ["recent-push", "more-active", "recent-release"]) expect(ids(row.suits)).not.toContain(id);
    expect(ids(row.notSuit)).toContain("archived");
  });

  it("fires nothing when the data is unknown", () => {
    const row = rowOf(
      alt({ repo: repo({ pushed_at: null, license: null, stargazers_count: 5000 }), release: { kind: "unavailable" } }),
      original({ pushedAt: null, license: null }),
    );
    expect(row.suits).toEqual([]);
    expect(ids(row.notSuit)).toEqual(["no-licence"]);
  });

  it("uses a 180 day push window and a 365 day release window", () => {
    expect(ids(rowOf(alt({ repo: repo({ pushed_at: daysAgo(180) }) })).suits)).toContain("recent-push");
    expect(ids(rowOf(alt({ repo: repo({ pushed_at: daysAgo(181) }) })).suits)).not.toContain("recent-push");
    expect(ids(rowOf(alt({ release: { kind: "ok", value: { published_at: daysAgo(365), tag_name: "v1" } } })).suits)).toContain("recent-release");
    expect(ids(rowOf(alt({ release: { kind: "ok", value: { published_at: daysAgo(366), tag_name: "v1" } } })).suits)).not.toContain("recent-release");
    expect(ids(rowOf(alt({ repo: repo({ pushed_at: daysAgo(366) }) })).notSuit)).toContain("stale-push");
    expect(ids(rowOf(alt({ repo: repo({ pushed_at: daysAgo(365) }) })).notSuit)).not.toContain("stale-push");
  });

  it("fires neither star rule when the star counts are equal", () => {
    const row = rowOf(alt({ repo: repo({ stargazers_count: 5000 }) }), original({ stars: 5000 }));
    expect(ids(row.suits)).not.toContain("more-stars");
    expect(ids(row.notSuit)).not.toContain("fewer-stars");
  });

  it("does not use the AI one-liner or any text that GitHub did not give", () => {
    const row = rowOf(alt());
    expect(JSON.stringify(row)).not.toMatch(/oneLiner/);
  });
});
