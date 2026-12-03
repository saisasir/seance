import { GhostIcon } from "../GhostGuide";

/**
 * The ghost guide's one line for a part of the Rebirth page (at most 15 words). It has the same ghost as the rest of
 * the app, in a quiet paper pill: the Rebirth page does not use the yellow marker colour.
 */
export function RebirthGhost({ line }: { line: string }) {
  return (
    <div data-ghost="rebirth">
      <p className="inline-flex max-w-full items-start gap-1.5 rounded-2xl border-2 border-line-strong bg-paper px-3 py-1.5 text-sm italic leading-snug text-ink">
        <GhostIcon className="mt-0.5 size-4 shrink-0 text-ink" />
        <span className="min-w-0">
          <span className="sr-only">Ghost guide says: </span>
          {line}
        </span>
      </p>
    </div>
  );
}
