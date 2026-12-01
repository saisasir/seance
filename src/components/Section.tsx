"use client";
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import type { SectionId } from "@/lib/copy";
import type { RepoStatus } from "@/lib/status";
import { GhostGuide } from "./GhostGuide";
import { usePhone } from "./usePhone";
/**
 * A jump button asks a card to open, because on a phone the card may be folded. The number changes on every click, so
 * a second click on the same button opens the card again after the reader folded it.
 */
export const OpenRequestContext = createContext<{ headingId: string | null; n: number }>({ headingId: null, n: 0 });
/**
 * A report section: a heading, the ghost guide's note, then the content. Featured sections get a rust frame.
 * A `collapsible` section folds into a bar on a phone and opens with a tap. On a larger screen it is always open.
 */
export function Section({
  id,
  title,
  status = "dead",
  className = "",
  compact = false,
  collapsible = false,
  children,
}: {
  id: SectionId;
  title: string;
  status?: RepoStatus;
  /** Extra classes, for a section that sits in a grid. */
  className?: string;
  /** For a card in a grid: a smaller heading, less padding and a smaller ghost guide. */
  compact?: boolean;
  /** Folds into a bar on a phone. The server renders it open, so nothing is hidden without JavaScript. */
  collapsible?: boolean;
  children: ReactNode;
}) {
  const headingId = `section-${id}`;
  const bodyId = useId();
  const phone = usePhone();
  const request = useContext(OpenRequestContext);
  const [userOpen, setUserOpen] = useState(false);
  const foldable = collapsible && phone;
  const folded = foldable && !userOpen;
  useEffect(() => {
    if (request.headingId === headingId) setUserOpen(true);
  }, [request, headingId]);
  const featured = id === "cause" || id === "score" || id === "steps";
  const titleNode = featured ? <span className="marked px-1">{title}</span> : title;
  return (
    <section
      aria-labelledby={headingId}
      data-section={id}
      data-emphasis={featured ? "featured" : "standard"}
      data-folded={folded ? "true" : undefined}
      className={`scroll-mt-24 min-w-0 overflow-hidden rounded-sm border-2 bg-paper-light shadow-card ${
        compact ? "p-4" : "p-5 sm:p-6"
      } ${featured ? "border-rust" : "border-line-strong"} ${className}`}
    >
      <div className={`flex items-center gap-3 ${folded ? "" : "border-b-2 border-dashed border-line pb-2"}`}>
        {featured && <span aria-hidden="true" className={`w-2 bg-rust ${compact ? "h-6" : "h-7"}`} />}
        <h2 id={headingId} className={`min-w-0 flex-1 font-typewriter font-bold text-ink ${compact ? "text-xl" : "text-2xl sm:text-[1.7rem]"}`}>
          {foldable ? (
            <button
              type="button"
              aria-expanded={!folded}
              aria-controls={bodyId}
              onClick={() => setUserOpen((open) => !open)}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2"
            >
              <span className="min-w-0">{titleNode}</span>
              <span aria-hidden="true" className="shrink-0 text-base text-ink-soft">
                {folded ? "\u25be" : "\u25b4"}
              </span>
            </button>
          ) : (
            titleNode
          )}
        </h2>
      </div>
      <div id={bodyId} hidden={folded}>
        <div className={compact ? "mt-3" : "mt-4"}>
          <GhostGuide section={id} status={status} compact={compact} />
        </div>
        <div className={compact ? "mt-4" : "mt-5"}>{children}</div>
      </div>
    </section>
  );
}