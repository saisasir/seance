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
 */
export function Gauge({ score, label, title = "Revival Score", compact = false }: { score: number; label: string; title?: string; compact?: boolean }) {
  const value = clampScore(score);

  return (
    <figure className={`mx-auto w-full text-center ${compact ? "max-w-[11rem]" : "max-w-xs"}`} data-testid="gauge">
      <div className="relative">
        <svg viewBox="0 0 200 108" role="img" aria-label={`${title} gauge`} className="w-full">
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
        <p className="absolute inset-x-0 bottom-0 leading-none">
          <span data-testid="gauge-value" className={`font-typewriter font-bold text-ink ${compact ? "text-4xl" : "text-5xl"}`}>
            {value}
          </span>
          <span aria-hidden="true" className="text-lg text-ink-soft">
            /100
          </span>
          <span className="sr-only"> out of 100</span>
        </p>
      </div>
      <figcaption className={compact ? "mt-3" : "mt-5"}>
        <span
          data-testid="gauge-label"
          className={`inline-block -rotate-6 rounded-sm border-rust font-typewriter font-bold uppercase tracking-wider text-rust-dark motion-safe:animate-stamp ${compact ? "border-2 px-3 py-0.5 text-sm" : "border-4 px-4 py-1 text-xl"}`}
        >
          {label}
        </span>
      </figcaption>
    </figure>
  );
}
