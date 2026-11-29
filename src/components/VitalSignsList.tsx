import { formatIsoDate, formatPercent, formatYearsSince } from "@/lib/format";
import type { VitalSigns } from "@/lib/schemas";

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-crypt-700 bg-crypt-950 px-4 py-3">
      <dt className="text-sm text-bone-dim">{label}</dt>
      <dd className="mt-1 break-words text-lg font-semibold">{value}</dd>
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
  return notes;
}

function backlogText(v: VitalSigns): string {
  const { openIssues, openPullRequests, pullRequestLimitReached } = v.backlog;
  const prs = pullRequestLimitReached ? `${openPullRequests}+ pull requests` : plural(openPullRequests, "pull request");
  return `${plural(openIssues, "issue")}, ${prs}`;
}

export function VitalSignsList({ vitals }: { vitals: VitalSigns }) {
  const license = vitals.metadata.license;
  return (
    <div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Item label="Last human commit" value={formatIsoDate(vitals.lastRealCommitDate)} />
        <Item label="Years since last human commit" value={formatYearsSince(vitals.daysSinceLastRealCommit)} />
        <Item label="Unanswered issues" value={formatPercent(vitals.percentUnansweredIssues)} />
        <Item label="Archived" value={vitals.archived ? "Yes" : "No"} />
        <Item label="License" value={license ? license.name : "None detected"} />
        <Item label="Open backlog" value={backlogText(vitals)} />
      </dl>
      <ul className="mt-3 space-y-1 text-sm text-bone-dim" data-testid="sample-notes">
        {sampleNotes(vitals).map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </div>
  );
}
