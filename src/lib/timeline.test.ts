import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { daysAgo, NOW, vitalsFixture } from "../../test/fixtures";
import type { VitalSigns } from "./schemas";
import { buildTimeline, EVENT_ORDER } from "./timeline";
// .kiro/specs/death-timeline. `overrides` replace fields of the computed vital signs.
const vitals = (overrides: Partial<VitalSigns> = {}): VitalSigns => ({ ...vitalsFixture(), ...overrides });
const ids = (t: ReturnType<typeof buildTimeline>) => t.events.map((e) => e.id);
describe("buildTimeline: verified events", () => {
  it("lists each dated event oldest first, with its label and source", () => {
    const v = vitals({
      metadata: { ...vitalsFixture().metadata, createdAt: "2015-03-01T00:00:00Z", pushedAt: daysAgo(40) },
      lastRealCommitDate: daysAgo(90),
      lastReleaseDate: daysAgo(400),
      lastMergedPullRequestDate: daysAgo(200),
    });
    const t = buildTimeline(v);
    expect(ids(t)).toEqual(["created", "last-release", "last-merge", "last-commit", "last-push"]);
    expect(t.events[0]).toMatchObject({ label: "Repository created", source: "GitHub repository record" });
    expect(t.events.find((e) => e.id === "last-push")?.label).toContain("a bot can cause it");
    expect(t.events.find((e) => e.id === "last-commit")?.source).toBe("GitHub commits, bots left out");
  });
  it("keeps the fixed order for events on the same date", () => {
    const same = "2024-01-10T10:00:00Z";
    const t = buildTimeline(vitals({ lastRealCommitDate: same, lastReleaseDate: same, lastMergedPullRequestDate: same, metadata: { ...vitalsFixture().metadata, pushedAt: same } }));
    const order = t.events.filter((e) => e.date === same).map((e) => e.id);
    expect(order).toEqual(["last-commit", "last-release", "last-merge", "last-push"]);
  });
  it("leaves out a date that is invalid or after the moment the vital signs were read, and says unknown", () => {
    const t = buildTimeline(vitals({ lastReleaseDate: "2031-01-01T00:00:00Z", lastMergedPullRequestDate: "2024-02-30T00:00:00Z" }));
    expect(ids(t)).not.toContain("last-release");
    expect(ids(t)).not.toContain("last-merge");
    expect(t.undated.map((u) => u.id)).toEqual(expect.arrayContaining(["release", "merge"]));
  });
});
describe("buildTimeline: facts with no date", () => {
  it("lists an archived repository without a date, and says GitHub does not say when", () => {
    const t = buildTimeline(vitals({ archived: true }));
    expect(t.undated[0]).toEqual({ id: "archived", text: "Archived on GitHub, so it is read-only. GitHub does not say when." });
  });
  it("says none found when GitHub answered with nothing, and unknown when it did not answer", () => {
    const none = buildTimeline(vitals({ lastReleaseDate: null, lastMergedPullRequestDate: null, unavailableSignals: [] }));
    expect(none.undated.find((u) => u.id === "release")?.text).toBe("Latest release: none found.");
    expect(none.undated.find((u) => u.id === "merge")?.text).toContain("none found");
    const unknown = buildTimeline(vitals({ lastReleaseDate: null, lastMergedPullRequestDate: null, unavailableSignals: ["release", "mergedPulls"] }));
    expect(unknown.undated.find((u) => u.id === "release")?.text).toBe("Latest release: unknown. GitHub did not answer.");
    expect(unknown.undated.find((u) => u.id === "merge")?.text).toContain("unknown");
    expect(unknown.undated.map((u) => u.text).join(" ")).not.toContain("none found");
  });
  it("says a missing last commit is none found in the sample, and a missing push is unknown", () => {
    const t = buildTimeline(vitals({ lastRealCommitDate: null, metadata: { ...vitalsFixture().metadata, pushedAt: null } }));
    expect(t.undated.find((u) => u.id === "commit")?.text).toBe("Last commit by a person: none found in the sample.");
    expect(t.undated.find((u) => u.id === "push")?.text).toBe("Last push: unknown.");
  });
});
describe("buildTimeline: the quiet period", () => {
  it("states the days since the freshest activity and which signal it came from", () => {
    expect(buildTimeline(vitals({ daysSinceLastActivity: 1, activitySource: "release" })).quiet).toBe("1 day since the freshest activity (the last release).");
    expect(buildTimeline(vitals({ daysSinceLastActivity: 2400, activitySource: "commit" })).quiet).toBe("2,400 days since the freshest activity (the last human commit).");
  });
  it("says unknown when there is no freshest activity", () => {
    expect(buildTimeline(vitals({ daysSinceLastActivity: null, activitySource: "none" })).quiet).toBe("Days since the freshest activity: unknown.");
    expect(buildTimeline(vitals({ daysSinceLastActivity: 5, activitySource: "none" })).quiet).toBe("Days since the freshest activity: unknown.");
  });
});
describe("buildTimeline: inferred trends", () => {
  const years = (counts: number[]) => counts.map((commits, i) => ({ year: 2022 + i, commits }));
  it("names the busiest and the latest year of the sample, and says it is inferred", () => {
    const t = buildTimeline(vitals({ commitsPerYear: years([5, 41, 3, 0, 0]), commitTrend: "declining" }));
    expect(t.trends.map((x) => x.text)).toEqual([
      "Busiest year in the sample: 2023 (41 commits).",
      "Latest year in the sample: 2026 (0 commits).",
      "The recent commit trend reads as declining.",
    ]);
    expect(t.basis).toMatch(/^Inferred from a sample of/);
  });
  it("gives a tie to the most recent year, and says the sample limit was reached", () => {
    const v = vitals({ commitsPerYear: years([0, 0, 7, 0, 7]) });
    const t = buildTimeline({ ...v, samples: { ...v.samples, commitLimitReached: true } });
    expect(t.trends[0]?.text).toBe("Busiest year in the sample: 2026 (7 commits).");
    expect(t.basis).toContain("The sample limit was reached, so older commits are not counted.");
  });
  it("says the trend is unknown when it is, and reads no trend from an empty sample", () => {
    expect(buildTimeline(vitals({ commitsPerYear: years([1, 0, 0, 0, 0]), commitTrend: "unknown" })).trends.at(-1)?.text).toBe("The commit trend is unknown.");
    const empty = buildTimeline(vitals({ commitsPerYear: years([0, 0, 0, 0, 0]) }));
    expect(empty.trends).toEqual([]);
    expect(empty.basis).toBe("The commit sample holds no commit, so no trend can be read.");
  });
});
describe("buildTimeline: properties", () => {
  const isoDay = fc.integer({ min: Date.parse("2008-01-01T00:00:00Z"), max: NOW.getTime() }).map((t) => new Date(t).toISOString());
  const maybe = fc.option(isoDay, { nil: null });
  const statuses = fc.constantFrom(...(["growing", "steady", "declining", "unknown"] as const));
  const input = fc.record({
    created: isoDay,
    commit: maybe,
    release: maybe,
    merge: maybe,
    push: maybe,
    archived: fc.boolean(),
    unavailable: fc.subarray(["release", "mergedPulls", "ci"] as const),
    trend: statuses,
    years: fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 5, maxLength: 5 }),
  });
  type Case = {
    created: string;
    commit: string | null;
    release: string | null;
    merge: string | null;
    push: string | null;
    archived: boolean;
    unavailable: ("release" | "mergedPulls" | "ci")[];
    trend: "growing" | "steady" | "declining" | "unknown";
    years: number[];
  };
  const make = (i: Case): VitalSigns => {
    const base = vitalsFixture();
    return vitals({
      metadata: { ...base.metadata, createdAt: i.created, pushedAt: i.push },
      lastRealCommitDate: i.commit,
      lastReleaseDate: i.release,
      lastMergedPullRequestDate: i.merge,
      archived: i.archived,
      unavailableSignals: i.unavailable,
      commitTrend: i.trend,
      commitsPerYear: i.years.map((commits, n) => ({ year: 2022 + n, commits })),
      fetchedAt: NOW.toISOString(),
    });
  };
  it("P1: the events are sorted by date, then by the fixed order", () => {
    fc.assert(
      fc.property(input, (i) => {
        const e = buildTimeline(make(i)).events;
        for (let n = 1; n < e.length; n++) {
          const [a, b] = [e[n - 1]!, e[n]!];
          const [da, db] = [Date.parse(a.date), Date.parse(b.date)];
          expect(da < db || (da === db && EVENT_ORDER.indexOf(a.id) < EVENT_ORDER.indexOf(b.id))).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });
  it("P2: every event date is a date of the input, and an event exists for each date given", () => {
    fc.assert(
      fc.property(input, (i) => {
        const t = buildTimeline(make(i));
        const given = [i.created, i.commit, i.release, i.merge, i.push].filter((d): d is string => d !== null);
        expect(t.events.map((e) => e.date).sort()).toEqual([...given].sort());
      }),
      { numRuns: 300 },
    );
  });
  it("P3: no text claims a death, an abandonment or a date of either", () => {
    fc.assert(
      fc.property(input, (i) => {
        const t = buildTimeline(make(i));
        const text = [...t.events.flatMap((e) => [e.label, e.source]), ...t.undated.map((u) => u.text), t.quiet, ...t.trends.map((x) => x.text), t.basis].join(" ");
        expect(text).not.toMatch(/\b(death|died|dead|abandon\w*)\b/i);
      }),
      { numRuns: 300 },
    );
  });
  it("P4: a signal GitHub did not answer never reads none found", () => {
    fc.assert(
      fc.property(input, (i) => {
        const t = buildTimeline(make({ ...i, release: null, merge: null, unavailable: ["release", "mergedPulls"] }));
        for (const u of t.undated.filter((x) => x.id === "release" || x.id === "merge")) expect(u.text).not.toContain("none found");
      }),
      { numRuns: 100 },
    );
  });
  it("P5: the same input gives the same timeline", () => {
    fc.assert(
      fc.property(input, (i) => {
        expect(buildTimeline(make(i))).toEqual(buildTimeline(make(i)));
      }),
      { numRuns: 100 },
    );
  });
  it("coverage guard: the generator reaches archived, missing dates and unavailable signals", () => {
    const samples = fc.sample(input, 200);
    expect(samples.some((s) => s.archived)).toBe(true);
    expect(samples.some((s) => s.release === null)).toBe(true);
    expect(samples.some((s) => s.unavailable.includes("release"))).toBe(true);
    expect(samples.some((s) => s.years.every((y) => y === 0))).toBe(false);
  });
});
