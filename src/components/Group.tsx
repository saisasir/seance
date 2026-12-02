import type { ReactNode } from "react";
/**
 * A small label over a row of related cards: Health, The fix, People & packages, Tools, More. It is a labelled
 * group, not a heading, so the heading outline of the page (one h2 per card) stays as it was. The id is a place
 * the jump buttons can scroll to.
 */
export function Group({ id, title, className = "", children }: { id: string; title: string; className?: string; children: ReactNode }) {
  const labelId = `group-${id}`;
  return (
    <div role="group" aria-labelledby={labelId} id={`group-panel-${id}`} data-group={id} className={`min-w-0 scroll-mt-40 ${className}`}>
      <p id={labelId} className="mb-3 font-typewriter text-xs font-bold uppercase tracking-[0.3em] text-ink-soft">
        {title}
      </p>
      {children}
    </div>
  );
}
