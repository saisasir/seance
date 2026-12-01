import { DIRECTION_LABELS, EVIDENCE_LABELS, SHOW_FIRST_EVIDENCE, showAll } from "@/lib/copy";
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
  const first = vitals.statusEvidence.slice(0, SHOW_FIRST_EVIDENCE);
  const rest = vitals.statusEvidence.slice(SHOW_FIRST_EVIDENCE);
  return (
    <div data-testid="status-evidence">
      <p className="text-ink-soft" data-testid="evidence-note">
        {vitals.evidenceNote}
      </p>
      <EvidenceList items={first} />
      {rest.length > 0 && (
        <details data-testid="status-evidence-rest">
          <summary className="mt-3 cursor-pointer font-typewriter text-sm font-bold text-rust-dark underline underline-offset-4">{showAll(vitals.statusEvidence.length)}</summary>
          <EvidenceList items={rest} />
        </details>
      )}
    </div>
  );
}
function EvidenceList({ items }: { items: VitalSigns["statusEvidence"] }) {
  return (
    <ul className="mt-3 divide-y divide-line rounded-sm border-2 border-line-strong" aria-label="Signals the status rules weighed">
      {items.map((item) => (
        <li key={item.signal} data-direction={item.direction} className="px-3 py-2">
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
  );
}