import { formatIsoDate } from "@/lib/format";
import type { Report } from "@/lib/report";
import { reportPath } from "@/lib/shareLink";

const LINK = "break-all font-semibold text-glow underline underline-offset-4 hover:brightness-125";

const pathFor = (fullName: string) => {
  const [owner = "", repo = ""] = fullName.split("/");
  return reportPath({ owner, repo });
};

/** Notes that change how to read the report: saved copy, rename, fork, or a README that says it moved. */
export function ReportNotices({ report }: { report: Report }) {
  const { vitals, savedExample } = report;
  const notes = [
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
    <div role="note" aria-label="Notes about this report" className="space-y-2 break-words rounded-2xl border-2 border-glow bg-crypt-900 p-5">
      {notes}
    </div>
  );
}
