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

function sampleNote(v: VitalSigns): string {
  const parts: string[] = [];
  parts.push(
    v.samples.commits === 0
      ? "GitHub returned no commits."
      : `Dates come from the latest ${v.samples.commits} commits${v.samples.commitLimitReached ? " (GitHub's limit for one request)" : ""}.`,
  );
  parts.push(
    v.samples.issues === 0
      ? "No issues were sampled, so the unanswered share is unknown."
      : `The unanswered share covers the ${v.samples.issues} most recent issues, not every issue.`,
  );
  return parts.join(" ");
}

export function VitalSignsList({ vitals }: { vitals: VitalSigns }) {
  const license = vitals.metadata.license;
  return (
    <div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Item label="Last commit" value={formatIsoDate(vitals.lastCommitDate)} />
        <Item label="Years since last commit" value={formatYearsSince(vitals.daysSinceLastCommit)} />
        <Item label="Unanswered issues" value={formatPercent(vitals.percentUnansweredIssues)} />
        <Item label="Archived" value={vitals.archived ? "Yes" : "No"} />
        <Item label="License" value={license ? license.name : "None detected"} />
      </dl>
      <p className="mt-3 text-sm text-bone-dim">{sampleNote(vitals)}</p>
    </div>
  );
}
