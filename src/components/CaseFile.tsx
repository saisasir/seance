import type { ReactNode } from "react";

/**
 * A case-file card: a sheet of paper with a cyan document tab sticking out of the top left, like a folder.
 * The tab is decoration (the heading inside names the content), so assistive technology skips it.
 */
export function CaseFile({ tab, children, className = "" }: { tab: string; children: ReactNode; className?: string }) {
  return (
    <div className={`relative mt-7 ${className}`}>
      <span
        aria-hidden="true"
        className="absolute -top-7 left-4 rounded-t-xl border-[length:var(--frame-width)] border-b-0 border-ink dark:border-line-strong bg-tab px-4 py-1 font-typewriter text-xs font-bold uppercase tracking-[0.18em] text-tab-ink"
      >
        {tab}
      </span>
      <div className="rounded-[1.25rem] rounded-tl-none border-[length:var(--frame-width)] border-ink dark:border-line-strong bg-paper-light px-5 py-6 shadow-card sm:px-8 sm:py-8">
        {children}
      </div>
    </div>
  );
}
