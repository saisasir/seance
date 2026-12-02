import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { botCommitAt, commitAt, daysAgo, deadVitalsFixture, NOW, vitalsFixture } from "../../test/fixtures";
import { buildReleaseReport } from "./releaseHistory";
import type { GitHubReleaseListItem, VitalSigns } from "./schemas";
import { buildHistory } from "./timelineHistory";
import { authorsPerYear } from "./vitals";

// .kiro/specs/timeline-history, Requirements 3-7 and properties P4, P5, P7.
const rel = (tag: string, published: string): GitHubReleaseListItem => ({ tag_name: tag, name: null, published_at: published, prerelease: false, draft: false });
const report = (items: GitHubReleaseListItem[] | null) => buildReleaseReport({ owner: "acme", repo: "widget" }, items, NOW);

describe("releases in the history", () => {
  it("lists release events oldest first with the last release date and the per-year counts", () => {
    const h = buildHistory(vitalsFixture(), report([rel("v2", "2024-02-01T00:00:00Z"), rel("v1", "2022-01-01T00:00:00Z"), rel("v1.1", "2022-06-01T00:00:00Z")]));
    expect(h.releases.state).toBe("ok");
    if (h.releases.state !== "ok") return;
    expect(h.releases.events.map((e) => e.tag)).toEqual(["v1", "v1.1", "v2"]);
    expect(h.releases.lastText).toBe("Last release: February 1, 2024.");
    expect(h.releases.perYear).toEqual([
      { year: 2022, count: 2 },
      { year: 2023, count: 0 },
      { year: 2024, count: 1 },
    ]);
    expect(h.releases.capNote).toBeNull();
  });
  it("says plainly that no releases were found, and that is different from unavailable", () => {
    const none = buildHistory(vitalsFixture(), report([])).releases;
    expect(none).toEqual({ state: "none", text: "No releases found." });
    const unavailable = buildHistory(vitalsFixture(), report(null)).releases;
    expect(unavailable.state).toBe("unavailable");
    expect(JSON.stringify(unavailable)).not.toMatch(/No releases found/);
    expect(buildHistory(vitalsFixture(), null).releases.state).toBe("unavailable");
  });
  it("says the list is capped at 100", () => {
    const many = Array.from({ length: 100 }, (_, i) => rel(`v${i}`, "2023-01-01T00:00:00Z"));
    const h = buildHistory(vitalsFixture(), report(many)).releases;
    expect(h.state === "ok" && h.capNote).toBe("Showing the latest 100 releases.");
  });
  it("mentions releases left out for having no usable date", () => {
    const h = buildHistory(vitalsFixture(), report([rel("ok", "2023-01-01T00:00:00Z"), rel("future", "2030-01-01T00:00:00Z")])).releases;
    expect(h.state === "ok" && h.undatedNote).toBe("1 release was left out because GitHub gave it no usable date.");
  });
});

describe("the archive note", () => {
  it("never gives an archive date. It says GitHub does not, and shows the last push", () => {
    const v = deadVitalsFixture();
    const h = buildHistory(v, null);
    expect(h.archive).toBe(
      `GitHub does not give the date a repository was archived. The nearest known date is the last push, on June 5, 2026. A bot can cause a push.`,
    );
  });
  it("says the push date is unknown when there is none, and says nothing for a repository that is not archived", () => {
    const v: VitalSigns = { ...deadVitalsFixture(), metadata: { ...deadVitalsFixture().metadata, pushedAt: null } };
    expect(buildHistory(v, null).archive).toBe("GitHub does not give the date a repository was archived. The last push date is unknown.");
    expect(buildHistory(vitalsFixture(), null).archive).toBeNull();
  });
  it("P4: the only date in the archive note is the last push date", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), (days) => {
        const base = deadVitalsFixture();
        const v: VitalSigns = { ...base, metadata: { ...base.metadata, pushedAt: daysAgo(days) } };
        const note = buildHistory(v, null).archive ?? "";
        const years = note.match(/\b(19|20)\d{2}\b/g) ?? [];
        expect(years).toEqual([String(new Date(daysAgo(days)).getUTCFullYear())]);
      }),
    );
  });
});

describe("contributors per year", () => {
  it("shows the distinct authors per year and says it comes from a sample of the latest N commits", () => {
    const base = vitalsFixture();
    const v: VitalSigns = { ...base, authorsPerYear: [2022, 2023, 2024, 2025, 2026].map((year, i) => ({ year, authors: i })), samples: { ...base.samples, commits: 42 } };
    const c = buildHistory(v, null).contributors;
    expect(c.kind).toBe("ok");
    if (c.kind !== "ok") return;
    expect(c.perYear).toHaveLength(5);
    expect(c.basis).toContain("from a sample of the latest 42 commits");
  });
  it("reads unknown for a saved report with no per-year authors, and when the sample is empty", () => {
    const base = vitalsFixture();
    const { authorsPerYear: _drop, ...rest } = base;
    expect(buildHistory(rest as VitalSigns, null).contributors.kind).toBe("unknown");
    const empty: VitalSigns = { ...base, samples: { ...base.samples, commits: 0 } };
    expect(buildHistory(empty, null).contributors.kind).toBe("unknown");
  });
});

describe("authorsPerYear (vitals)", () => {
  it("counts distinct human authors per UTC year, leaves bots out and keeps no names", () => {
    const alice = { login: "alice", type: "User" };
    const bob = { login: "Bob", type: "User" };
    const commits = [
      commitAt("2026-01-01T00:00:00Z", alice),
      commitAt("2026-02-01T00:00:00Z", alice),
      commitAt("2026-03-01T00:00:00Z", { login: "bob", type: "User" }),
      commitAt("2025-03-01T00:00:00Z", bob),
      botCommitAt("2025-04-01T00:00:00Z"),
    ];
    const r = authorsPerYear(commits, NOW);
    expect(r.map((y) => y.year)).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(r.map((y) => y.authors)).toEqual([0, 0, 0, 1, 2]);
  });
  it("P7: authors per year never exceed the human commits of that year", () => {
    const login = fc.constantFrom("a", "b", "c", "d");
    const commit = fc.record({ t: fc.integer({ min: Date.UTC(2020, 0, 1), max: NOW.getTime() }), login, bot: fc.boolean() });
    fc.assert(
      fc.property(fc.array(commit, { maxLength: 60 }), (items) => {
        const commits = items.map((i) => commitAt(new Date(i.t).toISOString(), { login: i.bot ? "x[bot]" : i.login, type: i.bot ? "Bot" : "User" }));
        for (const y of authorsPerYear(commits, NOW)) {
          const humans = items.filter((i) => !i.bot && new Date(i.t).getUTCFullYear() === y.year).length;
          expect(y.authors).toBeLessThanOrEqual(humans);
        }
      }),
    );
  });
});

describe("issues and pull requests", () => {
  it("shows the issue numbers as facts dated by the report time, and says no history is collected", () => {
    const base = vitalsFixture();
    const v: VitalSigns = { ...base, percentUnansweredIssues: 25, samples: { ...base.samples, issues: 4 }, backlog: { ...base.backlog, openIssues: 6, openPullRequests: 1, daysSinceOldestOpenPullRequest: 20 } };
    const h = buildHistory(v, null);
    expect(h.issues[0]).toBe("On June 15, 2026: 6 open issues.");
    expect(h.issues).toContain("25% of the latest 4 sampled issues have no reply.");
    expect(h.issues.join(" ")).toContain("not collected");
    expect(h.pulls[0]).toBe("On June 15, 2026: 1 open pull request. The oldest is 20 days old.");
  });
  it("says unknown when no issue was sampled, and when GitHub did not answer for merged pull requests", () => {
    const base = vitalsFixture();
    const v: VitalSigns = { ...base, percentUnansweredIssues: null, samples: { ...base.samples, issues: 0 }, unavailableSignals: ["mergedPulls"], lastMergedPullRequestDate: null };
    const h = buildHistory(v, null);
    expect(h.issues.join(" ")).toContain("Share of sampled issues with no reply: unknown");
    expect(h.pulls.join(" ")).toContain("Last merged pull request opened by a person: unknown");
    const answered = buildHistory({ ...v, unavailableSignals: [] }, null);
    expect(answered.pulls.join(" ")).toContain("none found");
  });
  it("P5: unavailable and none found never swap", () => {
    const v = vitalsFixture();
    expect(JSON.stringify(buildHistory(v, null).releases)).not.toContain("none");
  });
});
