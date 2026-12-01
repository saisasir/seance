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
  children,
}: {
  id: SectionId;
  title: string;
  status?: RepoStatus;
  /** Extra classes, for a section that sits in a grid. */
  className?: string;
  children: ReactNode;
}) {
  const headingId = `section-${id}`;
  const featured = id === "cause" || id === "score" || id === "steps";
  return (
    <section
      aria-labelledby={headingId}
      data-section={id}
      data-emphasis={featured ? "featured" : "standard"}
      className={`scroll-mt-24 min-w-0 overflow-hidden rounded-sm border-2 bg-paper-light p-5 shadow-card sm:p-6 ${
        featured ? "border-rust" : "border-line-strong"
      } ${className}`}
    >
      <div className="flex items-center gap-3 border-b-2 border-dashed border-line pb-3">
        {featured && <span aria-hidden="true" className="h-7 w-2 bg-rust" />}
        <h2 id={headingId} className="font-typewriter text-2xl font-bold text-ink sm:text-[1.7rem]">
          {featured ? <span className="marked px-1">{title}</span> : title}
        </h2>
      </div>
      <div className="mt-4">
        <GhostGuide section={id} status={status} />
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
