import type { Autopsy } from "../src/lib/autopsy";
import type { GitHubCommit, GitHubRepo, VitalSigns } from "../src/lib/schemas";
import { computeVitalSigns, type RepoSnapshot } from "../src/lib/vitals";

export const NOW = new Date("2026-06-15T12:00:00Z");
const DAY_MS = 86_400_000;

export const daysAgo = (days: number, now: Date = NOW): string => new Date(now.getTime() - days * DAY_MS).toISOString();

export const repoMeta = (overrides: Partial<GitHubRepo> = {}): GitHubRepo => ({
  stargazers_count: 120,
  forks_count: 14,
  open_issues_count: 7,
  archived: false,
  license: { spdx_id: "MIT", name: "MIT License" },
  default_branch: "main",
  created_at: "2015-03-01T00:00:00Z",
  pushed_at: daysAgo(10),
  description: "A tiny widget toolkit.",
  ...overrides,
});

export const commitAt = (date: string): GitHubCommit => ({ commit: { author: { date }, committer: { date } } });

export const snapshot = (overrides: Partial<RepoSnapshot> = {}): RepoSnapshot => ({
  repo: repoMeta(),
  commits: [commitAt(daysAgo(10)), commitAt(daysAgo(40)), commitAt(daysAgo(400))],
  issues: [
    { title: "Crash on startup", comments: 3 },
    { title: "Docs link is broken", comments: 0 },
    { title: "Support Node 22", comments: 1 },
    { title: "Memory leak in parser", comments: 2 },
  ],
  forks: [
    { full_name: "alice/widget", pushed_at: daysAgo(30) },
    { full_name: "bob/widget", pushed_at: daysAgo(500) },
  ],
  readme: { text: "# Example\nA project.", truncated: false },
  ...overrides,
});

export const reportFixture = (
  vitals: Partial<VitalSigns> = {},
  autopsy: Partial<Autopsy> = {},
): { vitals: VitalSigns; autopsy: Autopsy } => ({
  vitals: { ...vitalsFixture(), ...vitals },
  autopsy: validAutopsy(autopsy),
});

export const vitalsFixture = (overrides: Partial<RepoSnapshot> = {}): VitalSigns =>
  computeVitalSigns({ owner: "acme", repo: "widget" }, snapshot(overrides), NOW);

export const validAutopsy = (overrides: Partial<Autopsy> = {}): Autopsy => ({
  causeOfDeath: "Development slowed after 2025. Most recent issues have replies, but commits are rare.",
  timeOfDeath: { date: "2026-06-05", reason: "This is the date of the last commit in the sample." },
  whatItWasMeantToDo: "It helps developers build small widgets.",
  whatBrokeIt: ["Few commits in recent years", "One in four sampled issues has no reply"],
  resurrectionSteps: ["Update the dependencies", "Triage the open issues", "Add a CI workflow"],
  modernAlternatives: [],
  confidence: "medium",
  evidence: ["lastCommitDate 2026-06-05", "percentUnansweredIssues 25"],
  ...overrides,
});