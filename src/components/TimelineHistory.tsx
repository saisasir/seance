import { formatIsoDate } from "@/lib/format";
import { HISTORY_COPY } from "@/lib/historyCopy";
import type { ReleaseReport } from "@/lib/releaseHistory";
import type { VitalSigns } from "@/lib/schemas";
import { buildHistory, type ReleaseEvent } from "@/lib/timelineHistory";
import type { PartState } from "./usePart";
import { YearBarChart } from "./YearBarChart";

const SUB = "font-typewriter text-lg font-bold";
const FACTS = "mt-2 list-disc space-y-1 pl-6";

function ReleaseItem({ e }: { e: ReleaseEvent }) {
  const label = `${e.tag}${e.name && e.name !== e.tag ? ` (${e.name})` : ""}${e.prerelease ? `, ${HISTORY_COPY.prerelease}` : ""}`;
  return (
    <li data-release={e.tag}>
      <p className="break-words font-bold">
        <time dateTime={e.date.slice(0, 10)}>{formatIsoDate(e.date)}</time>:{" "}
        {e.url ? (
          <a href={e.url} target="_blank" rel="noreferrer noopener" className="text-rust-dark underline underline-offset-4">
            {label}
          </a>
        ) : (
          label
        )}
      </p>
    </li>
  );
}

/**
 * The extra readings of the project timeline: releases, contributors per year, issues, pull requests and the archive
 * note. Dated GitHub facts are labelled verified. The contributor chart rests on a commit sample, so it is labelled
 * inferred. Nothing is drawn from a single number. See .kiro/specs/timeline-history.
 */
export function TimelineHistory({ vitals, releases }: { vitals: VitalSigns; releases: PartState<ReleaseReport> }) {
  const history = buildHistory(vitals, releases.status === "ready" ? releases.value : null);
  const rel = history.releases;
  return (
    <div className="space-y-5" data-testid="timeline-history">
      <h3 className="font-typewriter text-xl font-bold">{HISTORY_COPY.heading}</h3>
      <section aria-label={HISTORY_COPY.releasesHeading} data-testid="history-releases">
        <h4 className={SUB}>
          {HISTORY_COPY.releasesHeading} <span className="text-sm font-normal text-ink-soft">({HISTORY_COPY.verified})</span>
        </h4>
        {releases.status === "loading" || releases.status === "idle" ? (
          <p className="mt-2 text-ink-soft" role="status">
            {releases.status === "idle" ? HISTORY_COPY.releasesIdle : HISTORY_COPY.releasesLoading}
          </p>
        ) : releases.status === "error" ? (
          <p className="mt-2" data-testid="history-releases-error">
            {HISTORY_COPY.releasesError}
          </p>
        ) : rel.state !== "ok" ? (
          <p className="mt-2" data-testid="history-releases-state" data-state={rel.state}>
            {rel.text}
          </p>
        ) : (
          <>
            <p className="mt-2 font-bold" data-testid="history-last-release">
              {rel.lastText}
            </p>
            {rel.capNote && <p className="text-sm text-ink-soft">{rel.capNote}</p>}
            {rel.undatedNote && <p className="text-sm text-ink-soft">{rel.undatedNote}</p>}
            <ol className="mt-2 space-y-1 border-l-2 border-ink pl-4 dark:border-line-strong" data-testid="history-release-events">
              {rel.events.slice(-3).map((e) => (
                <ReleaseItem key={e.tag} e={e} />
              ))}
            </ol>
            {rel.events.length > 3 && (
              <details className="mt-2">
                <summary className="cursor-pointer font-semibold focus-visible:outline-3 focus-visible:outline-offset-2">{HISTORY_COPY.allReleases(rel.events.length)}</summary>
                <ol className="mt-2 space-y-1 border-l-2 border-ink pl-4 dark:border-line-strong" data-testid="history-release-all">
                  {rel.events.map((e) => (
                    <ReleaseItem key={e.tag} e={e} />
                  ))}
                </ol>
              </details>
            )}
            <p className="mt-1 text-sm text-ink-soft">{HISTORY_COPY.releaseSource}</p>
            <div className="mt-3">
              <h5 className="font-bold">{HISTORY_COPY.releasesChart}</h5>
              <YearBarChart data={rel.perYear.map((y) => ({ year: y.year, value: y.count }))} title={HISTORY_COPY.releasesChart} unit="releases" testId="chart-releases" />
              <p className="text-sm text-ink-soft">{HISTORY_COPY.releasesChartNote}</p>
            </div>
          </>
        )}
      </section>
      <section aria-label={HISTORY_COPY.contributorsHeading} data-testid="history-contributors">
        <h4 className={SUB}>
          {HISTORY_COPY.contributorsHeading} <span className="text-sm font-normal text-ink-soft">({HISTORY_COPY.inferred})</span>
        </h4>
        {history.contributors.kind === "ok" ? (
          <>
            <YearBarChart
              data={history.contributors.perYear.map((y) => ({ year: y.year, value: y.authors }))}
              title={HISTORY_COPY.contributorsHeading}
              unit="contributors"
              barClass="fill-ink-soft"
              testId="chart-contributors"
            />
            <p className="text-sm text-ink-soft">
              {HISTORY_COPY.contributorsNote} {history.contributors.basis}
            </p>
          </>
        ) : (
          <p className="mt-2" data-testid="history-contributors-unknown">
            {history.contributors.text}
          </p>
        )}
      </section>
      <section aria-label={HISTORY_COPY.issuesHeading} data-testid="history-issues">
        <h4 className={SUB}>{HISTORY_COPY.issuesHeading}</h4>
        <ul className={FACTS}>
          {history.issues.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      <section aria-label={HISTORY_COPY.pullsHeading} data-testid="history-pulls">
        <h4 className={SUB}>{HISTORY_COPY.pullsHeading}</h4>
        <ul className={FACTS}>
          {history.pulls.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
      {history.archive && (
        <section aria-label={HISTORY_COPY.archiveHeading} data-testid="history-archive">
          <h4 className={SUB}>{HISTORY_COPY.archiveHeading}</h4>
          <p className="mt-2">{history.archive}</p>
        </section>
      )}
      <p className="text-sm text-ink-soft">{HISTORY_COPY.method}</p>
    </div>
  );
}
