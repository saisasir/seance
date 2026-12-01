import { TIMELINE_COPY } from "@/lib/copy";
import { formatIsoDate } from "@/lib/format";
import type { VitalSigns } from "@/lib/schemas";
import { buildTimeline } from "@/lib/timeline";

/**
 * Dated facts from GitHub, then what is known without a date, then readings of the commit sample.
 * Everything is built from the vital signs already on the page. It never states a date of death.
 */
export function DeathTimeline({ vitals }: { vitals: VitalSigns }) {
  const timeline = buildTimeline(vitals);
  return (
    <div className="mt-6 space-y-5" data-testid="death-timeline">
      <div>
        <h3 className="font-typewriter text-lg font-bold">{TIMELINE_COPY.eventsHeading}</h3>
        <ol className="mt-3 space-y-2 border-l-2 border-line-strong pl-4" data-testid="timeline-events">
          {timeline.events.map((e) => (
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
      <ul className="list-disc space-y-1 pl-6" data-testid="timeline-undated">
        {timeline.undated.map((u) => (
          <li key={u.id} data-fact={u.id}>
            {u.text}
          </li>
        ))}
      </ul>
      <p data-testid="timeline-quiet" className="font-bold">
        {timeline.quiet}
      </p>
      <div>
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
      <p className="text-sm text-ink-soft">{TIMELINE_COPY.method}</p>
    </div>
  );
}
