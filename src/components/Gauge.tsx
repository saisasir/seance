import type { CSSProperties } from "react";
const RADIUS = 80;
/** Length of the half-circle arc, used to draw a partial arc with a dash. */
export const GAUGE_TOTAL = Math.PI * RADIUS;
const ARC = `M ${100 - RADIUS} 100 A ${RADIUS} ${RADIUS} 0 0 1 ${100 + RADIUS} 100`;
export const clampScore = (score: number): number =>
  Number.isFinite(score) ? Math.min(100, Math.max(0, Math.round(score))) : 0;
/**
 * Half-circle Revival Score gauge. The score is real text, not only drawing, so screen readers read it.
 * The label gets a "stamped" animation, which motion-safe: turns off for reduced motion.
 * `compact` is for the small tile in the report: the score as a big number and the label as a pill. The arc stays in
 * the page for assistive technology, and is not drawn.
 */
export function Gauge({ score, label, title = "Revival Score", compact = false }: { score: number; label: string; title?: string; compact?: boolean }) {
  const value = clampScore(score);
  const arc = (
    <svg viewBox="0 0 200 108" role="img" aria-label={`${title} gauge`} className={compact ? "sr-only" : "w-full"}>
      <path d={ARC} fill="none" strokeWidth="16" className="stroke-paper-deep" />
      <path
        d={ARC}
        fill="none"
        strokeWidth="16"
        strokeDasharray={GAUGE_TOTAL}
        strokeDashoffset={GAUGE_TOTAL * (1 - value / 100)}
        className="stroke-rust motion-safe:animate-gauge"
        style={{ "--gauge-total": GAUGE_TOTAL } as CSSProperties}
      />
    </svg>
  );
  if (compact) {
    return (
      <figure data-testid="gauge">
        {arc}
        <p className="leading-none">
          <span data-testid="gauge-value" className="font-typewriter text-5xl font-bold text-ink">
            {value}
          </span>
          <span aria-hidden="true" className="text-xl text-ink-soft">
            /100
          </span>
          <span className="sr-only"> out of 100</span>
        </p>
        <figcaption className="mt-2">
          <span
            data-testid="gauge-label"
            className="inline-block rounded-full border-2 border-ink bg-white px-3 py-0.5 font-typewriter text-xs font-bold uppercase tracking-wide text-ink dark:border dark:border-line-strong dark:bg-transparent dark:text-rust-dark"
          >
            {label}
          </span>
        </figcaption>
      </figure>
    );
  }
  return (
    <figure className="mx-auto w-full max-w-xs text-center" data-testid="gauge">
      <div className="relative">
        {arc}
        <p className="absolute inset-x-0 bottom-0 leading-none">
          <span data-testid="gauge-value" className="font-typewriter text-5xl font-bold text-ink">
            {value}
          </span>
          <span aria-hidden="true" className="text-lg text-ink-soft">
            /100
          </span>
          <span className="sr-only"> out of 100</span>
        </p>
      </div>
      <figcaption className="mt-5">
        <span
          data-testid="gauge-label"
          className="inline-block -rotate-6 rounded-sm border-4 border-rust px-4 py-1 font-typewriter text-xl font-bold uppercase tracking-wider text-rust-dark motion-safe:animate-stamp"
        >
          {label}
        </span>
      </figcaption>
    </figure>
  );
}
