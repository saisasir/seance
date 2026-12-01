import { buildCommunityFixes, type CommunityReport } from "../src/lib/communityFixes";
import { buildCatalogue, type Catalogue } from "../src/lib/evidence";
import type { RawPlan } from "../src/lib/recoveryPlan";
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
