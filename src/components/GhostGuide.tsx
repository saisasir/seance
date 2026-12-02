import { ghostLine, type SectionId } from "@/lib/copy";
import type { RepoStatus } from "@/lib/status";

/** Decorative: the words next to it carry the meaning, so assistive technology skips it. */
export function GhostIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 72" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M8 66V30C8 14 18 4 32 4s24 10 24 26v36l-8-8-8 8-8-8-8 8-8-8z"
        fill="currentColor"
      />
      <circle cx="24" cy="30" r="4.5" className="fill-paper-light" />
      <circle cx="40" cy="30" r="4.5" className="fill-paper-light" />
      <ellipse cx="32" cy="45" rx="5" ry="6.5" className="fill-paper-light" />
    </svg>
  );
}

/** The ghost guide and its one line for a section. */
/** `compact` is for a narrow card: a smaller ghost and a smaller, tighter line. The words are the same. */
export function GhostGuide({ section, status = "dead", compact = false }: { section: SectionId; status?: RepoStatus; compact?: boolean }) {
  return (
    <div className={`flex items-start ${compact ? "gap-2" : "gap-2.5 sm:gap-3"}`} data-ghost={section}>
      <GhostIcon className={`shrink-0 text-ink ${compact ? "mt-0.5 size-6" : "mt-1 size-8 sm:mt-0.5 sm:size-10"}`} />
      <p
        className={`min-w-0 rounded-2xl border border-line-strong bg-white dark:bg-marker italic text-ink shadow-card ${
          compact ? "px-2 py-1 text-xs leading-snug" : "px-3 py-2 text-sm leading-relaxed sm:px-4"
        }`}
      >
        <span className="sr-only">Ghost guide says: </span>
        {ghostLine(section, status)}
      </p>
    </div>
  );
}
