import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { commitAt, daysAgo, repoMeta, validAutopsy, vitalsFixture } from "../../test/fixtures";
import { aliveProblems, ALIVE_NO_PROBLEMS, allowedDeathDates, applyStatusRules, isBackedItem, NOTHING_BROKEN } from "./autopsyChecks";
import type { VitalSigns } from "./schemas";

/**
 * The default fixture is alive: 6 open issues, 1 open pull request opened 20 days ago (7 in GitHub's total),
 * 1 of 4 sampled issues without a reply (25%), and an MIT license.
 */
const alive = vitalsFixture();

describe("the fixture", () => {
  it("has the numbers the tests below rely on", () => {
    expect(alive.status).toBe("alive");
    expect(alive.backlog).toEqual({ openIssues: 6, openPullRequests: 1, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: 20 });
    expect(alive.metadata.openIssuesAndPullRequests).toBe(7);
    expect(alive.percentUnansweredIssues).toBe(25);
    expect(alive.samples.issues).toBe(4);
    expect(alive.hasLicense).toBe(true);
  });
});

describe("applyStatusRules for an alive repository", () => {
  it("keeps the analyst's list when every item is backed by a number in the vital signs", () => {
    const a = validAutopsy({
      whatBrokeIt: ["6 issues are still open", "1 pull request has waited 20 days", "About 25% of the 4 newest issues have no reply", "7 open items in total"],
    });
    expect(applyStatusRules(a, alive)).toBe(a);
  });

  it("accepts thousands separators and a share within 1 point", () => {
    const big = { ...alive, backlog: { ...alive.backlog, openIssues: 1234 }, percentUnansweredIssues: 33.3333 };
    const a = validAutopsy({ whatBrokeIt: ["1,234 open issues", "33% of recent issues have no reply", "33.3% unanswered"] });
    expect(applyStatusRules(a, big)).toBe(a);
  });

  it.each([
    ["an item with no number", ["6 open issues", "Few commits in recent years"]],
    ["a number that is not in the vital signs", ["6 open issues", "The last release was in 2019"]],
    ["a backed number next to an invented one", ["6 open issues and 40 failing tests"]],
    ["a license complaint when GitHub found a license", ["The license is missing"]],
  ])("replaces the whole list when one item has %s", (_name, whatBrokeIt) => {
    const checked = applyStatusRules(validAutopsy({ whatBrokeIt }), alive);
    expect(checked.whatBrokeIt).toEqual(aliveProblems(alive));
  });

  it("accepts a license item when GitHub found no license", () => {
    const unlicensed = { ...alive, hasLicense: false };
    const a = validAutopsy({ whatBrokeIt: ["No license file, so reuse terms are unclear", "6 open issues"] });
    expect(applyStatusRules(a, unlicensed)).toBe(a);
  });

  it("builds the replacement from the vital signs, in a fixed order", () => {
    expect(aliveProblems(alive)).toEqual([
      "6 open issues.",
      "1 open pull request, the oldest waiting 20 days.",
      "No reply on 25% of the 4 most recent issues.",
    ]);
    expect(aliveProblems({ ...alive, hasLicense: false }).at(-1)).toBe("GitHub found no license, so the terms for reuse are unclear.");
  });

  it("says when the pull request list hit its limit", () => {
    const full = { ...alive, backlog: { openIssues: 50, openPullRequests: 100, pullRequestLimitReached: true, daysSinceOldestOpenPullRequest: 900 } };
    expect(aliveProblems(full).slice(0, 2)).toEqual(["Up to 50 open issues.", "At least 100 open pull requests, the oldest waiting 900 days."]);
  });

  it("says no problems show when nothing applies", () => {
    const calm = vitalsFixture({ repo: repoMeta({ open_issues_count: 0 }), pulls: [], issues: [{ title: "Thanks", comments: 2 }], commits: [commitAt(daysAgo(3))] });
    expect(calm.status).toBe("alive");
    expect(aliveProblems(calm)).toEqual([ALIVE_NO_PROBLEMS]);
    expect(applyStatusRules(validAutopsy({ whatBrokeIt: ["The build is broken"] }), calm).whatBrokeIt).toEqual([ALIVE_NO_PROBLEMS]);
  });
});

describe("applyStatusRules for other statuses", () => {
  it("says nothing is broken for a complete project, whatever the analyst wrote", () => {
    const a = validAutopsy({ whatBrokeIt: ["6 open issues", "Another invented problem"] });
    expect(applyStatusRules(a, { ...alive, status: "complete" }).whatBrokeIt).toEqual([NOTHING_BROKEN]);
  });

  it("leaves a dead project's list alone", () => {
    const a = validAutopsy();
    expect(applyStatusRules(a, { ...alive, status: "dead" })).toBe(a);
  });
});

describe("P5: an alive report only lists problems the vital signs back", () => {
  const facts: fc.Arbitrary<VitalSigns> = fc
    .record({
      openIssues: fc.integer({ min: 0, max: 5000 }),
      openPullRequests: fc.integer({ min: 0, max: 100 }),
      oldest: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: null }),
      percent: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
      issues: fc.integer({ min: 0, max: 30 }),
      hasLicense: fc.boolean(),
    })
    .map(({ openIssues, openPullRequests, oldest, percent, issues, hasLicense }) => ({
      ...alive,
      backlog: {
        openIssues,
        openPullRequests,
        pullRequestLimitReached: openPullRequests === 100,
        daysSinceOldestOpenPullRequest: openPullRequests === 0 ? null : oldest,
      },
      metadata: { ...alive.metadata, openIssuesAndPullRequests: openIssues + openPullRequests },
      percentUnansweredIssues: issues === 0 ? null : percent,
      samples: { ...alive.samples, issues },
      hasLicense,
    }));

  const word = fc.constantFrom("open", "issues", "pull", "requests", "license", "stale", "reply", "build", "broken", "v2", "days");
  const item = fc.oneof(
    fc.array(word, { minLength: 1, maxLength: 6 }).map((w) => w.join(" ")),
    fc.tuple(fc.integer({ min: 0, max: 6000 }), word).map(([n, w]) => `${n.toLocaleString("en-US")} ${w}`),
  );

  it("every final item is backed, or is the fixed no-problems sentence", () => {
    fc.assert(
      fc.property(facts, fc.array(item, { minLength: 1, maxLength: 5 }), (v, whatBrokeIt) => {
        for (const out of applyStatusRules(validAutopsy({ whatBrokeIt }), v).whatBrokeIt) {
          expect(out === ALIVE_NO_PROBLEMS || isBackedItem(out, v)).toBe(true);
        }
      }),
    );
  });

  it("the code-built list is always backed, short, and within the schema limits", () => {
    fc.assert(
      fc.property(facts, (v) => {
        const list = aliveProblems(v);
        expect(list.length).toBeGreaterThanOrEqual(1);
        expect(list.length).toBeLessThanOrEqual(5);
        for (const out of list) {
          expect(out.length).toBeLessThanOrEqual(160);
          expect(out === ALIVE_NO_PROBLEMS || isBackedItem(out, v)).toBe(true);
        }
      }),
    );
  });
});

describe("signal-depth: the new numbers back items too", () => {
  const rich = {
    ...alive,
    daysSinceLastRelease: 42,
    daysSinceLastMergedPullRequest: 17,
    distinctContributors12m: 3,
    issueCloseRate: 61.5,
  };

  it("accepts release age, merge age, contributors, and the close rate", () => {
    const a = validAutopsy({
      whatBrokeIt: ["The last release was 42 days ago", "Only 3 people committed this year", "The last merge was 17 days ago", "62% of sampled issues are closed"],
    });
    expect(applyStatusRules(a, rich)).toBe(a);
  });

  it("still rejects a number that is none of them", () => {
    expect(applyStatusRules(validAutopsy({ whatBrokeIt: ["The last release was 43 days ago"] }), rich).whatBrokeIt).toEqual(aliveProblems(rich));
  });
});

describe("signal-depth: allowed dates include the last release and the last merge", () => {
  it("lets the analyst name the release or merge date as the time of death", () => {
    const v = { ...alive, lastReleaseDate: "2024-02-01T10:00:00Z", lastMergedPullRequestDate: "2024-03-05T23:00:00Z" };
    expect(allowedDeathDates(v)).toEqual(["2026-06-05", "2024-02-01", "2024-03-05"]);
  });
});
