import { AI_NOTES_UNAVAILABLE, AI_REASON_COPY } from "@/lib/copy";
import { formatIsoDate } from "@/lib/format";
import type { Report } from "@/lib/report";
import { reportPath } from "@/lib/shareLink";

const LINK = "break-all font-semibold text-rust-dark underline underline-offset-4 hover:brightness-125";

const pathFor = (fullName: string) => {
  const [owner = "", repo = ""] = fullName.split("/");
  return reportPath({ owner, repo });
};

/** Notes that change how to read the report: saved copy, rename, fork, or a README that says it moved. */
export function ReportNotices({ report }: { report: Report }) {
  const { vitals, savedExample } = report;
  const ai = report.aiAvailable ? null : AI_REASON_COPY[report.aiFailure?.reason ?? "BAD_ANSWER"];
  const notes = [
    ai && (
      <p key="ai" data-notice="ai-unavailable">
        <span className="font-bold text-rust-dark">{AI_NOTES_UNAVAILABLE}</span> {ai.happened} {ai.nextStep}
      </p>
    ),
    savedExample && (
      <p key="saved" data-notice="saved">
        Saved example report from {formatIsoDate(savedExample.savedAt)}. The live autopsy failed, so this copy came out of
        the archive. Try again in a few minutes for a fresh one.
      </p>
    ),
    vitals.renamedFrom && (
      <p key="renamed" data-notice="renamed">
        GitHub now calls this repository {vitals.owner}/{vitals.repo}. You asked for {vitals.renamedFrom}.
      </p>
    ),
    vitals.forkOf && (
      <p key="fork" data-notice="fork">
        This is a fork of {vitals.forkOf.parent.fullName}.{" "}
        <a href={pathFor(vitals.forkOf.parent.fullName)} className={LINK}>
          Analyze the original?
        </a>
      </p>
    ),
    vitals.movedTo && (
      <p key="moved" data-notice="moved">
        The README mentions a move to {vitals.movedTo.fullName}.{" "}
        <a href={pathFor(vitals.movedTo.fullName)} className={LINK}>
          Analyze the new home?
        </a>
      </p>
    ),
  ].filter(Boolean);

  if (notes.length === 0) return null;
  return (
    <div role="note" aria-label="Notes about this report" className="space-y-2 break-words rounded-sm border-2 border-l-8 border-rust bg-paper-light p-5 shadow-card">
      {notes}
    </div>
  );
}
