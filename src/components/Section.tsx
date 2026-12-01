import type { ReactNode } from "react";
import type { SectionId } from "@/lib/copy";
import type { RepoStatus } from "@/lib/status";
import { GhostGuide } from "./GhostGuide";

/** A report section: a heading, the ghost guide's note, then the content. Featured sections get a rust frame. */
export function Section({
  id,
  title,
  status = "dead",
  className = "",
  compact = false,
  children,
}: {
  id: SectionId;
  title: string;
  status?: RepoStatus;
  /** Extra classes, for a section that sits in a grid. */
  className?: string;
  /** For a card in a grid: a smaller heading, less padding and a smaller ghost guide. */
  compact?: boolean;
  children: ReactNode;
}) {
  const headingId = `section-${id}`;
  const featured = id === "cause" || id === "score" || id === "steps";
  return (
    <section
      aria-labelledby={headingId}
      data-section={id}
      data-emphasis={featured ? "featured" : "standard"}
      className={`scroll-mt-24 min-w-0 overflow-hidden rounded-sm border-2 bg-paper-light shadow-card ${
        compact ? "p-4" : "p-5 sm:p-6"
      } ${
        featured ? "border-rust" : "border-line-strong"
      } ${className}`}
    >
      <div className="flex items-center gap-3 border-b-2 border-dashed border-line pb-2">
        {featured && <span aria-hidden="true" className={`w-2 bg-rust ${compact ? "h-6" : "h-7"}`} />}
        <h2 id={headingId} className={`font-typewriter font-bold text-ink ${compact ? "text-xl" : "text-2xl sm:text-[1.7rem]"}`}>
          {featured ? <span className="marked px-1">{title}</span> : title}
        </h2>
      </div>
      <div className={compact ? "mt-3" : "mt-4"}>
        <GhostGuide section={id} status={status} compact={compact} />
      </div>
      <div className={compact ? "mt-4" : "mt-5"}>{children}</div>
    </section>
  );
}
