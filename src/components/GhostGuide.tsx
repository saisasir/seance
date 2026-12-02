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

/**
 * The ghost guide and its one line for a section: a small pill with the ghost inside it.
 * `compact` is for a narrow card: a smaller, tighter line. The words are the same.
 */
export function GhostGuide({ section, status = "dead", compact = false }: { section: SectionId; status?: RepoStatus; compact?: boolean }) {
  return (
    <div data-ghost={section}>
      <p
        className={`inline-flex max-w-full items-start gap-1.5 rounded-2xl border-2 border-ink bg-marker italic leading-snug text-ink dark:border dark:border-line-strong ${
          compact ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm"
        }`}
      >
        <GhostIcon className={`shrink-0 text-ink ${compact ? "mt-px size-3.5" : "mt-0.5 size-4"}`} />
        <span className="min-w-0">
          <span className="sr-only">Ghost guide says: </span>
          {ghostLine(section, status)}
        </span>
      </p>
    </div>
  );
}