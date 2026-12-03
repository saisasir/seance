import type { VitalSigns } from "@/lib/schemas";
import { licenseState } from "@/lib/rebirth/prompt";
import { FACTS_HEADING, FACTS_NOTE, FACTS_STATUS_NOTE, GHOST_FACTS } from "@/lib/rebirthCopy";
import { forwardRef } from "react";
import { RebirthGhost } from "./RebirthGhost";

const UNKNOWN = "Unknown";
const day = (iso: string | null): string => (iso === null ? UNKNOWN : iso.slice(0, 10));

function licenseText(v: VitalSigns): string {
  const state = licenseState(v.metadata.license);
  if (state === "none") return "None found by GitHub";
  if (state === "unclear") return "Unidentified by GitHub";
  return `${v.metadata.license?.spdxId ?? UNKNOWN}`;
}

/** The verified facts the prompt will state, so the user can check them before generating. Facts stay plain. */
export const FactsPreview = forwardRef<HTMLHeadingElement, { vitals: VitalSigns }>(function FactsPreview({ vitals: v }, headingRef) {
  const rows: [string, string][] = [
    ["Repository", `${v.owner}/${v.repo}`],
    ["Stars (current count)", String(v.metadata.stars)],
    ["Forks (current count)", String(v.metadata.forks)],
    ["Created", day(v.metadata.createdAt)],
    ["Last pushed", day(v.metadata.pushedAt)],
    ["Archived", v.archived ? "Yes" : "No"],
    ["Latest full release", v.lastReleaseDate === null ? (v.unavailableSignals.includes("release") ? `${UNKNOWN} (GitHub did not answer)` : "None found") : day(v.lastReleaseDate)],
    ["License", licenseText(v)],
    ["Séance's rule-based status", `${v.status} (evidence ${v.evidenceStrength})`],
  ];
  return (
    <section aria-labelledby="rebirth-facts-heading" className="flex flex-col gap-3">
      <RebirthGhost line={GHOST_FACTS} />
      <h2 id="rebirth-facts-heading" ref={headingRef} tabIndex={-1} className="font-typewriter text-2xl font-bold outline-none">
        {FACTS_HEADING}
      </h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-sm border-2 border-line bg-paper px-3 py-2">
            <dt className="text-xs font-bold uppercase tracking-wider text-ink-soft">{label}</dt>
            <dd className="mt-0.5 break-words font-typewriter text-base">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-ink-soft">{FACTS_NOTE}</p>
      <p className="text-sm text-ink-soft">{FACTS_STATUS_NOTE}</p>
    </section>
  );
});
