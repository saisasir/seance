import { IconBadge } from "./Icon";
import { MoreFrame, useCardMore } from "./Section";
import { TIMELINE_COPY } from "@/lib/copy";
import { formatIsoDate } from "@/lib/format";
import type { VitalSigns } from "@/lib/schemas";
import type { ReleaseReport } from "@/lib/releaseHistory";
import { buildTimeline } from "@/lib/timeline";
import { TimelineHistory } from "./TimelineHistory";
import type { PartState } from "./usePart";

/**
 * Dated facts from GitHub, then what is known without a date, then readings of the commit sample.
 * Everything is built from the vital signs already on the page. It never states a date of death.
 */
/**
 * `releases` is the release list loaded for the timeline (.kiro/specs/timeline-history). When it is given, "Show more"
 * also opens the release history, the contributor chart, the issue and pull request facts and the archive note.
 */
export function DeathTimeline({ vitals, releases, className = "", wideClassName = "" }: { vitals: VitalSigns; releases?: PartState<ReleaseReport>; className?: string; wideClassName?: string }) {
  return (
    <MoreFrame testId="death-timeline" className={className} wideClassName={wideClassName}>
      <TimelineBody vitals={vitals} releases={releases} />
    </MoreFrame>
  );
}
/** Three dated events and the quiet line first. "Show more" opens every event, the undated facts and the method. */
function TimelineBody({ vitals, releases }: { vitals: VitalSigns; releases: PartState<ReleaseReport> | undefined }) {
  const timeline = buildTimeline(vitals);
  const FIRST = 3;
  // With the history, the archive fact moves into its own note, so it is not listed twice.
  const undated = releases ? timeline.undated.filter((u) => u.id !== "archived") : timeline.undated;
  const base = timeline.events.length > FIRST || undated.length > 0 ? Math.max(0, timeline.events.length - FIRST) + undated.length : null;
  const hidden = releases ? (base ?? 0) + 1 : base;
  const wide = useCardMore(hidden);
  return (
    <>
      <div className="flex items-center gap-3 border-b-[3px] border-dashed border-line pb-2.5 dark:border-b dark:border-dotted dark:border-line-strong"><IconBadge name="clock" /><h3 className="font-typewriter text-xl font-bold">{TIMELINE_COPY.title}</h3></div>
      <div>
        <h3 className="font-typewriter text-lg font-bold">{TIMELINE_COPY.eventsHeading}</h3>
        <ol className="mt-3 space-y-2 border-l-2 border-ink dark:border-line-strong pl-4" data-testid="timeline-events">
          {(wide ? timeline.events : timeline.events.slice(0, FIRST)).map((e) => (
            <li key={e.id} data-event={e.id}>
              <p className="font-bold">
                <time dateTime={e.date.slice(0, 10)}>{formatIsoDate(e.date)}</time>: {e.label}
              </p>
              <p className="text-sm text-ink-soft">
                {TIMELINE_COPY.verified}. Source: {e.source}.
              </p>
            </li>
          ))}
        </ol>
        {timeline.events.length === 0 && <p>{TIMELINE_COPY.noEvents}</p>}
      </div>
      {wide && (
        <ul className="list-disc space-y-1 pl-6" data-testid="timeline-undated">
          {undated.map((u) => (
            <li key={u.id} data-fact={u.id}>
              {u.text}
            </li>
          ))}
        </ul>
      )}
      <p data-testid="timeline-quiet" className="font-bold">
        {timeline.quiet}
      </p>
      {wide && releases && <TimelineHistory vitals={vitals} releases={releases} />}
      {wide && !releases && <p className="text-sm text-ink-soft">{TIMELINE_COPY.method}</p>}
    </>
  );
}

/**
 * What the commit sample suggests, under the commits-per-year chart. These are readings, not facts, and the text says
 * so and says how many commits they rest on.
 */
export function CommitReadings({ vitals }: { vitals: VitalSigns }) {
  const timeline = buildTimeline(vitals);
  return (
    <div className="mt-5 border-t-2 border-dashed border-line pt-4" data-testid="commit-readings">
      <h3 className="font-typewriter text-lg font-bold">{TIMELINE_COPY.trendsHeading}</h3>
      {timeline.trends.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-6" data-testid="timeline-trends">
          {timeline.trends.map((t) => (
            <li key={t.id} data-trend={t.id}>
              {t.text}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-ink-soft" data-testid="timeline-basis">
        {timeline.basis} {TIMELINE_COPY.inferred}
      </p>
    </div>
  );
}
