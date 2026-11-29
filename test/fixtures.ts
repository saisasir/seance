import type { Autopsy } from "../src/lib/autopsy";
import type { AiFailureReason } from "../src/lib/errors";
import type { Report, ReportAutopsy } from "../src/lib/report";
import type { GitHubCommit, GitHubRepo, VitalSigns } from "../src/lib/schemas";
import { computeVitalSigns, type RepoSnapshot } from "../src/lib/vitals";

export const NOW = new Date("2026-06-15T12:00:00Z");
const DAY_MS = 86_400_000;

export const daysAgo = (days: number, now: Date = NOW): string => new Date(now.getTime() - days * DAY_MS).toISOString();

export const repoMeta = (overrides: Partial<GitHubRepo> = {}): GitHubRepo => ({
  full_name: "acme/widget",
  stargazers_count: 120,
  forks_count: 14,
  open_issues_count: 7,
  archived: false,
  fork: false,
  license: { spdx_id: "MIT", name: "MIT License" },
  default_branch: "main",
  created_at: "2015-03-01T00:00:00Z",
  pushed_at: daysAgo(10),
  description: "A tiny widget toolkit.",
  ...overrides,
});

/** A commit by a human, unless `author` says otherwise. */
export const commitAt = (date: string, author: GitHubCommit["author"] = { login: "alice", type: "User" }): GitHubCommit => ({
  author,
  commit: { author: { date, name: author?.login ?? "Alice" }, committer: { date } },
});

export const botCommitAt = (date: string, login = "dependabot[bot]"): GitHubCommit => commitAt(date, { login, type: "Bot" });

export const snapshot = (overrides: Partial<RepoSnapshot> = {}): RepoSnapshot => ({
  repo: repoMeta(),
  commits: [commitAt(daysAgo(10)), commitAt(daysAgo(40)), commitAt(daysAgo(400))],
  issues: [
    { title: "Crash on startup", comments: 3 },
    { title: "Docs link is broken", comments: 0 },
    { title: "Support Node 22", comments: 1 },
    { title: "Memory leak in parser", comments: 2 },
  ],
  pulls: [{ created_at: daysAgo(20) }],
  forks: [
    { full_name: "alice/widget", pushed_at: daysAgo(30) },
    { full_name: "bob/widget", pushed_at: daysAgo(500) },
  ],
  readme: { text: "# Example\nA project.", truncated: false },
  // signal-depth: no release, no merged pull request, no CI runs, and every optional request answered.
  release: null,
  closedPulls: [],
  ciRuns: [],
  unavailable: [],
  ...overrides,
});

export const vitalsFixture = (overrides: Partial<RepoSnapshot> = {}): VitalSigns =>
  computeVitalSigns({ owner: "acme", repo: "widget" }, snapshot(overrides), NOW);

/** VitalSigns for a dead repository: archived, so dead by the first rule. */
export const deadVitalsFixture = (overrides: Partial<RepoSnapshot> = {}): VitalSigns =>
  vitalsFixture({ repo: repoMeta({ archived: true }), ...overrides });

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

/** The autopsy after Séance's checks, as the API returns it. */
export const reportAutopsy = (overrides: Partial<ReportAutopsy> = {}): ReportAutopsy => {
  const { modernAlternatives: _proposed, ...rest } = validAutopsy();
  return { ...rest, modernAlternatives: [], ...overrides };
};

export const reportFixture = (vitals: Partial<VitalSigns> = {}, autopsy: Partial<ReportAutopsy> = {}): Report => ({
  vitals: { ...vitalsFixture(), ...vitals },
  autopsy: reportAutopsy(autopsy),
  aiAvailable: true,
});

/** A report whose AI step failed: live numbers, no coroner's notes (signal-depth, Requirement 5.3). */
export const vitalsOnlyReportFixture = (vitals: Partial<VitalSigns> = {}, reason: AiFailureReason = "KEY_MISSING"): Report => ({
  vitals: { ...vitalsFixture(), ...vitals },
  autopsy: null,
  aiAvailable: false,
  aiFailure: { reason },
});
