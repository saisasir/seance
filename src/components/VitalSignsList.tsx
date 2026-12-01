import { SHOW_FIRST_VITALS, showAll } from "@/lib/copy";
import { formatIsoDate, formatPercent, formatYearsSince } from "@/lib/format";
import type { OptionalSignal, VitalSigns } from "@/lib/schemas";
import type { CiStatus, CommitTrend } from "@/lib/status";

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 border-l-4 border-line-strong bg-paper px-4 py-3">
      <dt className="text-xs font-bold uppercase tracking-wider text-ink-soft">{label}</dt>
      <dd className="mt-1 break-words font-typewriter text-lg font-bold">{value}</dd>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Exactly what was sampled, and where a limit means numbers may be undercounted. */
export function sampleNotes(v: VitalSigns): string[] {
  const s = v.samples;
  const notes = [`Based on the last ${plural(s.commits, "commit")} and ${plural(s.issues, "issue")}.`];
  if (s.botCommits > 0) {
    notes.push(`${plural(s.botCommits, "bot commit")} ignored, so dates and counts reflect human work only.`);
  }
  if (s.commitLimitReached) notes.push("100 commits is GitHub's limit for one request, so older years may be undercounted.");
  if (s.issues >= 30) notes.push("30 issues is the sample limit, so the unanswered share covers only the most recent ones.");
  if (s.issues === 0) notes.push("No issues were sampled, so the unanswered share is unknown.");
  if (v.backlog.pullRequestLimitReached) notes.push("At least 100 pull requests are open. The real number may be higher.");
  if (s.closedPullRequests > 0) notes.push(`Merges come from the ${plural(s.closedPullRequests, "most recently closed pull request")}.`);
  if (v.unavailableSignals.length > 0) {
    const names = v.unavailableSignals.map((u) => UNAVAILABLE_NAMES[u]).join(" and ");
    notes.push(`GitHub did not answer for ${names}, so those signals are unknown. Try again later for a fuller picture.`);
  }
  return notes;
}

const UNAVAILABLE_NAMES: Record<OptionalSignal, string> = { release: "releases", mergedPulls: "merged pull requests", ci: "CI" };
const GITHUB_SILENT = "unknown (GitHub did not answer)";
const TREND_TEXT: Record<CommitTrend, string> = { growing: "Growing", steady: "Steady", declining: "Declining", unknown: "unknown" };
const CI_TEXT: Record<CiStatus, string> = { passing: "Passing", failing: "Failing", unknown: "unknown" };

/** A date, "none" when GitHub said there is none, or unknown when GitHub did not answer. */
function optionalDate(v: VitalSigns, signal: OptionalSignal, date: string | null, none: string): string {
  if (v.unavailableSignals.includes(signal)) return GITHUB_SILENT;
  return date === null ? none : formatIsoDate(date);
}

function backlogText(v: VitalSigns): string {
  const { openIssues, openPullRequests, pullRequestLimitReached } = v.backlog;
  const prs = pullRequestLimitReached ? `${openPullRequests}+ pull requests` : plural(openPullRequests, "pull request");
  return `${plural(openIssues, "issue")}, ${prs}`;
}

export function VitalSignsList({ vitals }: { vitals: VitalSigns }) {
  const license = vitals.metadata.license;
  const items: { label: string; value: string }[] = [
    { label: "Last human commit", value: formatIsoDate(vitals.lastRealCommitDate) },
    { label: "Years since last human commit", value: formatYearsSince(vitals.daysSinceLastRealCommit) },
    { label: "Unanswered issues", value: formatPercent(vitals.percentUnansweredIssues) },
    { label: "Archived", value: vitals.archived ? "Yes" : "No" },
    { label: "License", value: license ? license.name : "None detected" },
    { label: "Open backlog", value: backlogText(vitals) },
    { label: "Last release", value: optionalDate(vitals, "release", vitals.lastReleaseDate, "None published") },
    { label: "Last merged pull request", value: optionalDate(vitals, "mergedPulls", vitals.lastMergedPullRequestDate, "None among recently closed") },
    { label: "People committing in the last year", value: vitals.distinctContributors12m === null ? "unknown" : String(vitals.distinctContributors12m) },
    { label: "Commit trend", value: TREND_TEXT[vitals.commitTrend] },
    { label: "Closed issues", value: formatPercent(vitals.issueCloseRate) },
    { label: "CI on the default branch", value: vitals.unavailableSignals.includes("ci") ? GITHUB_SILENT : CI_TEXT[vitals.ciStatus] },
  ];
  const notes = sampleNotes(vitals);
  return (
    <div data-testid="vital-signs">
      <dl className="grid gap-3 sm:grid-cols-2">
        {items.slice(0, SHOW_FIRST_VITALS).map((item) => (
          <Item key={item.label} label={item.label} value={item.value} />
        ))}
      </dl>
      <details data-testid="vital-signs-rest">
        <summary className="mt-3 cursor-pointer font-typewriter text-sm font-bold text-rust-dark underline underline-offset-4">{showAll(items.length)}</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {items.slice(SHOW_FIRST_VITALS).map((item) => (
            <Item key={item.label} label={item.label} value={item.value} />
          ))}
        </dl>
      </details>
      {/* The sampling notes stay in view: they say what the numbers cannot show. */}
      <ul className="mt-3 space-y-1 text-sm text-ink-soft" data-testid="sample-notes">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}