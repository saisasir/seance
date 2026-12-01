import { DIRECTION_LABELS, EVIDENCE_LABELS } from "@/lib/copy";
import type { VitalSigns } from "@/lib/schemas";

const DIRECTION_STYLE: Record<string, string> = {
  alive: "border-tab-ink bg-tab text-tab-ink",
  decay: "border-rust bg-paper-light text-rust-dark",
  neutral: "border-line-strong bg-paper text-ink-soft",
};

/**
 * Every signal the status rules weighed, in the order code checked them, with which way each points.
 * The direction is written in words, never shown by color alone. See .kiro/specs/signal-depth, Requirement 6.2.
 * One card per signal instead of a table, so it fits a narrow card and never scrolls sideways.
 */
export function StatusEvidence({ vitals }: { vitals: VitalSigns }) {
  return (
    <div>
      <p className="text-ink-soft" data-testid="evidence-note">
        {vitals.evidenceNote}
      </p>
      <ul className="mt-3 divide-y divide-line rounded-sm border-2 border-line-strong md:grid md:grid-cols-2 md:gap-2 md:divide-y-0 md:border-0 xl:block xl:divide-y xl:border-2" data-testid="status-evidence" aria-label="Signals the status rules weighed">
        {vitals.statusEvidence.map((item) => (
          <li key={item.signal} data-direction={item.direction} className="px-3 py-2 md:rounded-sm md:border-2 md:border-line md:bg-paper xl:rounded-none xl:border-0 xl:bg-transparent">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-semibold">{EVIDENCE_LABELS[item.signal]}</span>
              <span
                className={`inline-block shrink-0 whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-bold ${DIRECTION_STYLE[item.direction] ?? ""}`}
              >
                {DIRECTION_LABELS[item.direction]}
              </span>
            </div>
            <p className="mt-0.5 break-words text-sm text-ink-soft">{item.value}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
