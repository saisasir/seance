import { z } from "zod";
import type { CommunityReport } from "./communityFixes";
import { allowedVerdicts, type Verdict } from "./planDecision";
import type { EcosystemPackage, EcosystemReport } from "./ecosystem";
import type { ReportAutopsy } from "./report";
import { gitHubRepoUrl, type VitalSigns } from "./schemas";

// The evidence catalogue: every fact the recovery plan may cite, written by code, each with a stable ID.
// The AI cites these IDs and nothing else. See .kiro/specs/recovery-architect.

export const VALUE_LIMIT = 300;
const TITLE_LIMIT = 120;

export const EVIDENCE_KINDS = [
  "status", "score", "activity", "commits", "issues", "backlog", "ci", "license", "archived", "readme",
  "pull", "fork", "alternative", "community", "alternatives", "dependencies", "scorecard", "ecosystem", "package", "recommendation",
] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** IDs hold letters, digits and . _ / - only, so one can never break out of a Markdown code span or a tag. */
export const EVIDENCE_ID = /^[A-Za-z0-9._/-]+$/;

export const evidenceEntrySchema = z.object({
  id: z.string().min(1).max(220).regex(EVIDENCE_ID),
  kind: z.enum(EVIDENCE_KINDS),
  label: z.string().min(1).max(100),
  value: z.string().min(1).max(VALUE_LIMIT),
  url: gitHubRepoUrl.or(z.string().regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/)).nullable(),
});
export type EvidenceEntry = z.infer<typeof evidenceEntrySchema>;

export type Catalogue = {
  entries: EvidenceEntry[];
  /** IDs that justify a critical priority. Decided by code from the vital signs. */
  blocking: ReadonlySet<string>;
  /**
   * Dates (YYYY-MM-DD) the AI may mention. They come only from fields code reads from GitHub's dates (commits,
   * releases, merges, pull request updates), never from text a stranger wrote, such as a pull request title.
   */
  dates: ReadonlySet<string>;
  /** Pull request numbers in the catalogue. */
  pullNumbers: ReadonlySet<number>;
  /** The community-fixes recommendation, written by code. Null when the community section failed. */
  recommendation: Pick<CommunityReport["recommendation"], "kind" | "title" | "detail"> | null;
  /** The decision verdicts that do not contradict the status or the recommendation. See planDecision.ts. */
  allowedVerdicts: readonly Verdict[];
};

/** "owner/repo" from a verified GitHub repository address. Only characters that are safe in an ID can match. */
const SLUG_FROM_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/;

const unknown = "unknown";
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
const days = (n: number | null) => (n === null ? unknown : plural(n, "day"));

export type CatalogueInput = {
  vitals: VitalSigns;
  /** Null when the community section could not be built. */
  community: CommunityReport | null;
  /** Null when the autopsy report was not available, so the verified alternatives are unknown. */
  alternatives: ReportAutopsy["modernAlternatives"] | null;
  /** The ecosystem record when it is already cached. Null or missing: the registry facts are unknown. */
  ecosystem?: EcosystemReport | null;
};

const yesNoUnknown = (b: boolean | null) => (b === null ? unknown : b ? "yes" : "no");

/**
 * One line of facts about a published package. Only structured values: the package name (a validated registry name,
 * letters, digits and . _ @ / ~ : + - only), dates, numbers and flags. No free text a registry or a stranger wrote.
 */
function packageValue(p: EcosystemPackage): string {
  const published = p.publishedAt === null || p.ageDays === null ? unknown : `${p.publishedAt.slice(0, 10)} (${days(p.ageDays)} ago)`;
  const downloads = p.weeklyDownloads === null ? unknown : plural(p.weeklyDownloads, "download");
  const advisories = p.advisoryCount === null ? unknown : String(p.advisoryCount);
  return `${p.system.toLowerCase()} package ${p.name}: latest version ${p.latestVersion ?? unknown}, published ${published}. Deprecated: ${yesNoUnknown(p.deprecated)}. Known advisories: ${advisories}. Weekly downloads: ${downloads}. Registry concerns: ${p.level}.`;
}

/** The facts about one repository as a list of IDs. Unknown facts are listed as "unknown", never left out. */
export function buildCatalogue({ vitals: v, community, alternatives, ecosystem = null }: CatalogueInput): Catalogue {
  const repoUrl = v.url;
  const entries: EvidenceEntry[] = [];
  const add = (id: string, kind: EvidenceKind, label: string, value: string, url: string | null = null) => {
    if (!entries.some((e) => e.id === id)) entries.push({ id, kind, label, value: cut(value, VALUE_LIMIT), url });
  };

  const sourceText = { commit: "last human commit", release: "last release", "merged-pr": "last merged pull request", none: "no activity found" }[v.activitySource];
  const years = v.commitsPerYear.map((y) => `${y.year}: ${y.commits}`).join(", ");

  add("STATUS", "status", "Status", `${v.status[0]?.toUpperCase()}${v.status.slice(1)}. The evidence rating is ${v.evidenceStrength}.`, repoUrl);
  add("SCORE", "score", "Revival Score", `Revival Score ${v.revival.score} of 100 (${v.revival.label}).`);
  add(
    "ACTIVITY",
    "activity",
    "Freshest activity",
    v.daysSinceLastActivity === null ? "Freshest activity: unknown." : `Freshest activity: ${sourceText}, ${days(v.daysSinceLastActivity)} ago.`,
  );
  add("COMMITS", "commits", "Commits per year", `Human commits per year in a sample of ${v.samples.commits}: ${years}.${v.samples.commitLimitReached ? " The sample limit was reached." : ""}`);
  const unanswered = v.percentUnansweredIssues === null ? unknown : `${Math.round(v.percentUnansweredIssues)}%`;
  const closed = v.issueCloseRate === null ? unknown : `${Math.round(v.issueCloseRate)}%`;
  add("ISSUES", "issues", "Issues", `Sampled issues with no reply: ${unanswered}. Sampled issues that are closed: ${closed}.`);
  add(
    "BACKLOG",
    "backlog",
    "Backlog",
    `${plural(v.backlog.openIssues, "open issue")}, ${plural(v.backlog.openPullRequests, "open pull request")}, oldest pull request ${days(v.backlog.daysSinceOldestOpenPullRequest)} old.`,
    repoUrl,
  );
  add("CI", "ci", "CI on the default branch", `CI on the default branch: ${v.ciStatus}.`);
  add("LICENSE", "license", "License", v.metadata.license ? `License: ${v.metadata.license.name}.` : "No license found.");
  if (v.archived) add("ARCHIVED", "archived", "Archived", "The repository is archived on GitHub, so it is read-only.", repoUrl);
  if (v.readmeSignal !== "none") add("README", "readme", "README signal", `README signal: ${v.readmeSignal}.`);

  // The community section always gets one entry that says what is known, so a failed check never reads as "nothing".
  if (community === null) {
    add("COMMUNITY", "community", "Community fixes", "Community fixes: unknown. GitHub did not answer, so open pull requests and forks were not checked.");
  } else {
    const found = community.findings.length;
    const partly = community.complete ? "" : " Part of the sample went unanswered.";
    add(
      "COMMUNITY",
      "community",
      "Community fixes",
      found === 0
        ? community.complete
          ? "Community fixes: no open pull request or fork with code changes was found in the sample."
          : "Community fixes: none found, but part of the sample went unanswered, so the answer is unknown."
        : `Community fixes: ${plural(found, "finding")} with code changes.${partly}`,
    );
  }
  if (community !== null) {
    const r = community.recommendation;
    add("RECOMMENDATION", "recommendation", "Code recommendation", `Code recommendation: ${r.title}. ${r.detail}`);
  }
  for (const f of community?.findings ?? []) {
    const label = f.kind === "pull" ? `Open pull request #${f.number ?? "?"}` : "Fork";
    const head = f.kind === "pull" ? `${label}: ${cut(f.title, TITLE_LIMIT)}.` : `Fork ${cut(f.title, TITLE_LIMIT)} has ${plural(f.humanCommitsAhead ?? 0, "human commit")} ahead.`;
    add(f.id, f.kind, label, `${head} ${f.whatChanged}`, f.url);
  }

  // Alternatives. The ID and the text come from the GitHub address code verified, never from the AI's own name for it.
  if (alternatives === null) {
    add("ALTERNATIVES", "alternatives", "Verified alternatives", "Verified alternatives: unknown. The autopsy report was not available.");
  } else {
    let any = false;
    for (const alt of alternatives) {
      const slug = alt.verified && alt.url ? SLUG_FROM_URL.exec(alt.url)?.[1] : undefined;
      if (slug === undefined) continue;
      any = true;
      add(`ALT-${slug}`, "alternative", "Verified alternative", `Verified alternative: ${slug}.`, alt.url);
    }
    if (!any) add("ALTERNATIVES", "alternatives", "Verified alternatives", "No verified alternatives were found.");
  }

  // Registry facts. Without a cached record they are unknown, and the plan never starts the registry requests.
  if (ecosystem === null) {
    add("ECOSYSTEM", "ecosystem", "Published packages", "Published packages, advisories and the OpenSSF Scorecard: unknown. The ecosystem record was not available.");
  } else {
    const sc = ecosystem.scorecard;
    const scText =
      sc === null
        ? ecosystem.sources.scorecard === "unavailable"
          ? "OpenSSF Scorecard: unknown. deps.dev did not answer."
          : "OpenSSF Scorecard: deps.dev has none for this repository."
        : `OpenSSF Scorecard: ${sc.overall === null ? unknown : `${sc.overall} of 10`}${ecosystem.scorecardSignals.some((x) => x.id === "scorecard-maintained") ? ", and the Maintained check scores 0" : ""}.`;
    add("SCORECARD", "scorecard", "OpenSSF Scorecard", scText);
    ecosystem.packages.forEach((pkg, i) => {
      add(`ECO-${i + 1}`, "package", "Published package", packageValue(pkg));
    });
    if (ecosystem.packages.length === 0) {
      add(
        "ECOSYSTEM",
        "ecosystem",
        "Published packages",
        ecosystem.sources.packages === "not-found"
          ? "Published packages: deps.dev maps none to this repository. That does not prove none exists."
          : ecosystem.sources.packages === "answered"
            ? "Published packages: deps.dev answered but lists no package for a registry Séance reads."
            : "Published packages: unknown. deps.dev did not answer.",
      );
    }
  }
  add("DEPENDENCIES", "dependencies", "Dependencies and advisories", "Dependency health and security advisories: unknown. Séance does not check them yet.");

  const blocking = new Set<string>();
  if (v.archived) blocking.add("ARCHIVED");
  if (v.ciStatus === "failing") blocking.add("CI");
  if (v.readmeSignal === "deprecated" || v.readmeSignal === "moved") blocking.add("README");

  // Dates come from GitHub's own date fields. Entry values are not scanned: they can hold a pull request title.
  const dates = new Set<string>();
  for (const d of [v.lastRealCommitDate, v.lastReleaseDate, v.lastMergedPullRequestDate]) {
    if (d) dates.add(d.slice(0, 10));
  }
  for (const f of community?.findings ?? []) if (f.date) dates.add(f.date.slice(0, 10));
  // Package dates are read by code from the registry's date field and shown in the ECO entries.
  for (const pkg of ecosystem?.packages ?? []) if (pkg.publishedAt) dates.add(pkg.publishedAt.slice(0, 10));

  const pullNumbers = new Set<number>();
  for (const f of community?.findings ?? []) if (f.kind === "pull" && f.number !== null) pullNumbers.add(f.number);

  const recommendation = community === null ? null : { kind: community.recommendation.kind, title: community.recommendation.title, detail: community.recommendation.detail };
  return { entries, blocking, dates, pullNumbers, recommendation, allowedVerdicts: allowedVerdicts(v.status, recommendation?.kind ?? null) };
}

/** One line per entry, the form the prompt uses. */
export const catalogueLines = (c: Catalogue): string[] => c.entries.map((e) => `${e.id} | ${e.label} | ${e.value}`);

export const catalogueIds = (c: Catalogue): Set<string> => new Set(c.entries.map((e) => e.id));
