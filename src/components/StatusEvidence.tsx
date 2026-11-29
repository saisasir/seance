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
 */
export function StatusEvidence({ vitals }: { vitals: VitalSigns }) {
  return (
    <div>
      <p className="text-ink-soft" data-testid="evidence-note">
        {vitals.evidenceNote}
      </p>
      <div className="mt-3 overflow-x-auto rounded-sm border-2 border-line-strong">
        <table className="w-full min-w-[28rem] border-collapse text-left text-sm sm:text-base" data-testid="status-evidence">
          <caption className="sr-only">Signals the status rules weighed</caption>
          <thead className="bg-paper-deep font-typewriter text-xs uppercase tracking-wider text-ink">
            <tr>
              <th scope="col" className="px-3 py-2">
                Signal
              </th>
              <th scope="col" className="px-3 py-2">
                Finding
              </th>
              <th scope="col" className="px-3 py-2">
                Reading
              </th>
            </tr>
          </thead>
          <tbody>
            {vitals.statusEvidence.map((item) => (
              <tr key={item.signal} data-direction={item.direction} className="border-t border-line align-top">
                <th scope="row" className="min-w-0 px-3 py-2 font-semibold">
                  {EVIDENCE_LABELS[item.signal]}
                </th>
                <td className="break-words px-3 py-2">{item.value}</td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-bold ${DIRECTION_STYLE[item.direction] ?? ""}`}
                  >
                    {DIRECTION_LABELS[item.direction]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
