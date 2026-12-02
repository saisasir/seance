import { DIRECTION_LABELS, EVIDENCE_LABELS, SHOW_FIRST_EVIDENCE } from "@/lib/copy";
import type { VitalSigns } from "@/lib/schemas";
import { useCardMore } from "./Section";
const DIRECTION_STYLE: Record<string, string> = {
  alive: "border-tab-ink bg-tab text-tab-ink",
  decay: "border-rust bg-white text-rust-dark dark:bg-transparent",
  neutral: "border-ink bg-white text-ink dark:border-line-strong dark:bg-transparent",
};
/**
 * Every signal the status rules weighed, in the order code checked them, with which way each points.
 * The direction is written in words, never shown by color alone. See .kiro/specs/signal-depth, Requirement 6.2.
 * The card shows the first four as one line each. "Show more" opens all of them, with the detail of each, in columns.
 */
export function StatusEvidence({ vitals }: { vitals: VitalSigns }) {
  const items = vitals.statusEvidence;
  const wide = useCardMore(items.length > SHOW_FIRST_EVIDENCE ? items.length - SHOW_FIRST_EVIDENCE : null);
  return (
    <div data-testid="status-evidence">
      <p className="text-sm text-ink-soft" data-testid="evidence-note">
        {vitals.evidenceNote}
      </p>
      <ul
        className={`mt-2 divide-y-2 divide-dashed divide-line ${wide ? "md:grid md:grid-cols-2 md:gap-x-10 md:divide-y-0 xl:grid-cols-3" : ""}`}
        aria-label="Signals the status rules weighed"
      >
        {(wide ? items : items.slice(0, SHOW_FIRST_EVIDENCE)).map((item) => (
          <li
            key={item.signal}
            data-direction={item.direction}
            className={`py-2 ${wide ? "md:border-b-2 md:border-dashed md:border-line" : ""}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0">{EVIDENCE_LABELS[item.signal]}</span>
              <span
                className={`inline-block shrink-0 whitespace-nowrap rounded-full border-2 px-2.5 py-0.5 text-xs font-bold dark:border ${DIRECTION_STYLE[item.direction] ?? ""}`}
              >
                {DIRECTION_LABELS[item.direction]}
              </span>
            </div>
            {/* The detail of each signal opens with the card. It stays in the page for a screen reader. */}
            <p className={wide ? "mt-0.5 break-words text-sm text-ink-soft" : "sr-only"}>{item.value}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
