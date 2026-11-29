import { ACTIVITY_SOURCE_TEXT, SCORE_EXPLAINER, SCORE_LIMITS_NOTE, SCORE_PART_LABELS } from "@/lib/copy";
import { SCORE_MAX, type ScoreBreakdown as Breakdown } from "@/lib/score";
import type { ActivitySource } from "@/lib/status";

const PARTS = Object.keys(SCORE_MAX) as (keyof Breakdown)[];

/**
 * Each part of the score as points out of its maximum, so users can see where the number comes from. The Activity
 * part says which date it came from. Below, what the score cannot see.
 */
export function ScoreBreakdown({ breakdown, activitySource }: { breakdown: Breakdown; activitySource: ActivitySource }) {
  return (
    <div className="mt-6">
      <p className="text-sm text-ink-soft">{SCORE_EXPLAINER}</p>
      <dl className="mt-3 grid gap-x-8 sm:grid-cols-2" data-testid="score-breakdown">
        {PARTS.map((part) => (
          <div key={part} className="flex items-baseline justify-between gap-3 border-b-2 border-dashed border-line px-1 py-2">
            <dt className="min-w-0 text-sm">
              {SCORE_PART_LABELS[part]}
              {part === "activity" && (
                <span className="block text-xs text-ink-soft" data-testid="activity-source">
                  {ACTIVITY_SOURCE_TEXT[activitySource]}
                </span>
              )}
            </dt>
            <dd className="shrink-0 font-typewriter text-lg font-bold">
              {breakdown[part]}
              <span className="text-ink-soft">/{SCORE_MAX[part]}</span>
              <span className="sr-only"> points</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-ink-soft" data-testid="score-limits">
        {SCORE_LIMITS_NOTE}
      </p>
    </div>
  );
}
