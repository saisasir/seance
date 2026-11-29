import { SCORE_EXPLAINER, SCORE_PART_LABELS } from "@/lib/copy";
import { SCORE_MAX, type ScoreBreakdown as Breakdown } from "@/lib/score";

const PARTS = Object.keys(SCORE_MAX) as (keyof Breakdown)[];

/** Each part of the score as points out of its maximum, so users can see where the number comes from. */
export function ScoreBreakdown({ breakdown }: { breakdown: Breakdown }) {
  return (
    <div className="mt-6">
      <p className="text-sm text-bone-dim">{SCORE_EXPLAINER}</p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="score-breakdown">
        {PARTS.map((part) => (
          <div key={part} className="flex items-baseline justify-between gap-3 rounded-lg border border-crypt-700 bg-crypt-950 px-4 py-2">
            <dt className="min-w-0 text-sm">{SCORE_PART_LABELS[part]}</dt>
            <dd className="shrink-0 font-semibold">
              {breakdown[part]}
              <span className="text-bone-dim">/{SCORE_MAX[part]}</span>
              <span className="sr-only"> points</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
