import { IconBadge } from "./Icon";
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
    <div className="min-w-0 space-y-5 rounded-[1.25rem] border-[length:var(--frame-width)] border-line-strong bg-paper-light shadow-card p-4 sm:p-5" data-testid="death-timeline">
      <div className="flex items-center gap-3 border-b-[3px] border-dashed border-line pb-2.5 dark:border-b dark:border-dotted dark:border-line-strong"><IconBadge name="clock" /><h3 className="font-typewriter text-xl font-bold">{TIMELINE_COPY.title}</h3></div>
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
      <p className="text-sm text-ink-soft">{TIMELINE_COPY.method}</p>
    </div>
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
