import { buildCommunityFixes, type CommunityReport } from "../src/lib/communityFixes";
import { buildCatalogue, type Catalogue } from "../src/lib/evidence";
import { checkPlan, planReportSchema, SCHEMA_VERSION, type PlanReport, type RawPlan } from "../src/lib/recoveryPlan";
import type { ReportAutopsy } from "../src/lib/report";
import type { VitalSigns } from "../src/lib/schemas";
import { daysAgo, NOW, vitalsFixture } from "./fixtures";

// Shared by the recovery plan hardening tests. Pull request 12 is the one real pull request in the catalogue.

export const communityReport = (title = "Fix memory leak"): CommunityReport =>
  buildCommunityFixes(
    { owner: "acme", repo: "widget", status: "dead", activeForks: [], metadata: { defaultBranch: "main" } },
    {
      pulls: [{ number: 12, title, user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) }],
      pullFiles: [{ number: 12, files: [{ filename: "src/a.js", additions: 4, deletions: 1 }] }],
      forks: [],
    },
    NOW,
  );

export const VITEST_ALT = { name: "vitest", oneLiner: "A test runner.", verified: true, url: "https://github.com/vitest-dev/vitest" } as const;

export const makeCatalogue = (
  options: {
    vitals?: Partial<VitalSigns>;
    community?: CommunityReport | null;
    alternatives?: ReportAutopsy["modernAlternatives"] | null;
  } = {},
): Catalogue =>
  buildCatalogue({
    vitals: { ...vitalsFixture(), ...options.vitals },
    community: options.community === undefined ? communityReport() : options.community,
    alternatives: options.alternatives === undefined ? [] : options.alternatives,
  });

export const rawAction = (overrides: Partial<RawPlan["actions"][number]> = {}): RawPlan["actions"][number] => ({
  title: "Revive the CI",
  area: "testing",
  priority: "high",
  why: "The default branch needs working CI.",
  steps: ["Read the failing log"],
  evidence: ["CI"],
  ...overrides,
});

/** Three valid actions by default. `first` replaces the first one, so a test can probe one field. */
export const rawPlan = (first: Partial<RawPlan["actions"][number]> = {}, overrides: Partial<RawPlan> = {}): RawPlan => ({
  summary: "A small project that can be revived.",
  actions: [
    rawAction({ title: "probe", ...first }),
    rawAction({ title: "second", evidence: ["STATUS"] }),
    rawAction({ title: "third", evidence: ["LICENSE"] }),
  ],
  risks: [],
  unknowns: [],
  ...overrides,
});

/** One item of a new section. `STATUS` is in every catalogue. */
export const item = (text = "A fact from the evidence.", evidence: string[] = ["STATUS"]): { text: string; evidence: string[] } => ({ text, evidence });

/**
 * A raw plan with every section filled, all of it valid for `makeCatalogue()`. The default catalogue is alive, so
 * the decision says "go". `overrides` replace whole fields.
 */
export const fullRawPlan = (overrides: Partial<RawPlan> = {}): RawPlan => ({
  ...rawPlan(),
  rootCauses: [item("No human commit for a long time.", ["ACTIVITY"]), item("The backlog grew unanswered.", ["BACKLOG", "ISSUES"])],
  currentState: [
    { ...item("The license is clear.", ["LICENSE"]), state: "works" },
    { ...item("CI is not passing.", ["CI"]), state: "broken" },
  ],
  migration: [item("Dependency health is unknown, so check it first.", ["DEPENDENCIES"])],
  testing: [item("Get CI green before any change.", ["CI"])],
  deployment: [item("Publish a release only after the tests pass.", ["CI", "STATUS"])],
  roadmap: {
    firstWeek: [item("Read the open pull request.", ["PR-12"])],
    firstMonth: [item("Triage the backlog.", ["BACKLOG"])],
    later: [item("Decide on a maintainer team.", ["COMMUNITY"])],
  },
  decision: { verdict: "go", reasons: [item("The project is alive.", ["STATUS"])] },
  ...overrides,
});

/** Checks `raw` against `c` and builds the validated report. Throws when the plan or the report is rejected. */
export const reportFrom = (c: Catalogue, raw: RawPlan = fullRawPlan(), generatedAt = NOW.toISOString()): PlanReport => {
  const checked = checkPlan(raw, c);
  if (!checked.ok) throw new Error(`fixture plan rejected: ${checked.error}`);
  return planReportSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    owner: "acme",
    repo: "widget",
    fullName: "acme/widget",
    generatedAt,
    plan: checked.value.plan,
    catalogue: c.entries,
    removed: checked.value.removed,
    lowered: checked.value.lowered,
    capped: checked.value.capped,
  });
};
/**
 * A community report with no pull requests and, when `forkCommits` > 0, one fork `carol/widget` that is that many
 * human commits ahead and was pushed 5 days ago. With 3 or more commits on a dead project, recommend() says "adopt-fork".
 * With none it says "none" (dead) or "continue" (alive).
 */
export const communityWith = (status: "dead" | "alive" | "complete", forkCommits = 0): CommunityReport =>
  buildCommunityFixes(
    {
      owner: "acme",
      repo: "widget",
      status,
      activeForks: forkCommits > 0 ? [{ fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(5) }] : [],
      metadata: { defaultBranch: "main" },
    },
    {
      pulls: [],
      pullFiles: [],
      forks:
        forkCommits > 0
          ? [
              {
                fullName: "carol/widget",
                result: {
                  kind: "ok",
                  compare: {
                    status: "ahead",
                    ahead_by: forkCommits,
                    total_commits: forkCommits,
                    commits: Array.from({ length: forkCommits }, (_, n) => ({
                      sha: `a${n}`,
                      author: { login: "carol", type: "User" },
                      commit: { author: { name: "Carol", date: daysAgo(5) }, message: `change ${n}` },
                    })),
                    files: [{ filename: "src/a.js", additions: 4, deletions: 1 }],
                  },
                },
              },
            ]
          : [],
    },
    NOW,
  );