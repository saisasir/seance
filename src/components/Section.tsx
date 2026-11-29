import type { ReactNode } from "react";
import type { SectionId } from "@/lib/copy";
import { GhostGuide } from "./GhostGuide";

/** A report section: a heading, the ghost guide's line, then the content. */
export function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  const headingId = `section-${id}`;
  return (
    <section
      aria-labelledby={headingId}
      data-section={id}
      className="rounded-2xl border border-crypt-700 bg-crypt-900 p-5 sm:p-6"
    >
      <h2 id={headingId} className="font-serif text-2xl text-bone">
        {title}
      </h2>
      <div className="mt-3">
        <GhostGuide section={id} />
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
