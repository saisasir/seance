import { GhostIcon } from "../GhostGuide";

/**
 * The ghost guide's one line for a part of the check-up page. It looks like the report's ghost guide, but the report's
 * GhostGuide is tied to the report's sections, so this one takes the line directly (at most 15 words).
 */
export function CheckupGhost({ line }: { line: string }) {
  return (
    <div data-ghost="checkup">
      <p className="inline-flex max-w-full items-start gap-1.5 rounded-2xl border-2 border-ink bg-marker px-3 py-1.5 text-sm italic leading-snug text-ink dark:border dark:border-line-strong">
        <GhostIcon className="mt-0.5 size-4 shrink-0 text-ink" />
        <span className="min-w-0">
          <span className="sr-only">Ghost guide says: </span>
          {line}
        </span>
      </p>
    </div>
  );
}
