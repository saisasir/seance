"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AlternativeRow, AlternativesReady, AlternativesReport } from "@/lib/alternativesCompare";
import { ALTERNATIVES_COPY, ERROR_COPY } from "@/lib/copy";
import { formatIsoDate } from "@/lib/format";
import type { UiError } from "./reportApi";
import type { PartLoader } from "./reportParts";

const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";
const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-4 py-2 font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: UiError }
  | { status: "done"; report: AlternativesReport };

/**
 * The comparison of the verified alternatives, built by the server from GitHub data only. It loads when the reader
 * presses the button, because each comparison costs GitHub requests. Shown only while `show` is true (the card is
 * open), and keeps its state when the card closes. GitHub text is rendered as plain text. Links are built by the server.
 */
export function AlternativesCompare({ load, show }: { load: PartLoader<AlternativesReport> | undefined; show: boolean }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(() => {
    if (!load) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setState({ status: "loading" });
    void load(next.signal).then((result) => {
      if (next.signal.aborted) return;
      setState(result.ok ? { status: "done", report: result.value } : { status: "error", error: result.error });
    });
  }, [load]);

  if (!show) return null;
  if (!load) return <p className="mt-3 text-sm text-ink-soft">{ALTERNATIVES_COPY.notRequested}</p>;

  return (
    <div className="mt-4 space-y-3" data-testid="alternatives-compare">
      {state.status === "idle" && (
        <div>
          <button type="button" onClick={start} className={BUTTON}>
            {ALTERNATIVES_COPY.button}
          </button>
          <p className="mt-2 text-sm text-ink-soft">{ALTERNATIVES_COPY.buttonHint}</p>
        </div>
      )}
      {state.status === "loading" && (
        <p role="status" className="font-typewriter text-ink-soft">
          {ALTERNATIVES_COPY.loading}
        </p>
      )}
      {state.status === "error" && <ErrorBlock error={state.error} retry={start} />}
      {state.status === "done" && <Done report={state.report} retry={start} />}
    </div>
  );
}

function ErrorBlock({ error, retry }: { error: UiError; retry: () => void }) {
  const copy = ERROR_COPY[error.code];
  return (
    <div role="alert" className="space-y-3">
      <p className="font-bold">{copy.headline}</p>
      <p>
        {copy.happened} {copy.nextStep}
      </p>
      <button type="button" onClick={retry} className={BUTTON}>
        {ALTERNATIVES_COPY.retry}
      </button>
    </div>
  );
}

function Done({ report, retry }: { report: AlternativesReport; retry: () => void }) {
  if (report.state === "not-ready") {
    return (
      <p data-testid="alternatives-not-ready" className="break-words">
        {ALTERNATIVES_COPY.notReady}
      </p>
    );
  }
  return <Ready report={report} retry={retry} />;
}

function Ready({ report, retry }: { report: AlternativesReady; retry: () => void }) {
  const o = report.original;
  return (
    <div className="space-y-4">
      {report.rows.length === 0 ? (
        <p>{ALTERNATIVES_COPY.noRows}</p>
      ) : (
        <>
          <p className="text-sm text-ink-soft" data-testid="alternatives-original">
            The original: last push {formatIsoDate(o.pushedAt)}
            {o.pushedAgo ? ` (${o.pushedAgo})` : ""}, {o.stars.toLocaleString("en-US")} stars, licence {o.licenseName ?? "none detected"}, archived{" "}
            {o.archived ? "yes" : "no"}.
          </p>
          <ul className="grid grid-cols-1 items-stretch gap-3 lg:grid-cols-3" data-testid="alternatives-rows">
            {report.rows.map((row) => (
              <li key={row.slug} data-alternative={row.slug} className="min-w-0 break-words rounded-xl border-2 border-ink bg-paper p-3 text-sm [overflow-wrap:anywhere] dark:border dark:border-line-strong">
                <Row row={row} />
              </li>
            ))}
          </ul>
        </>
      )}
      {report.omitted > 0 && <p className="text-sm">{ALTERNATIVES_COPY.omitted(report.omitted)}</p>}
      {!report.complete && (
        <div className="space-y-2" role="status">
          <p className="text-sm">{ALTERNATIVES_COPY.incomplete}</p>
          <button type="button" onClick={retry} className={BUTTON}>
            {ALTERNATIVES_COPY.retry}
          </button>
        </div>
      )}
      <p className="text-xs text-ink-soft">{ALTERNATIVES_COPY.method}</p>
    </div>
  );
}

function Link({ row }: { row: AlternativeRow }) {
  return (
    <a href={row.url} target="_blank" rel="noopener noreferrer" className={LINK}>
      {row.name}
      <span className="sr-only"> on GitHub (opens in a new tab)</span>
    </a>
  );
}

function Row({ row }: { row: AlternativeRow }) {
  if (row.status === "unavailable") {
    return (
      <div className="space-y-2">
        <p className="font-bold">
          <Link row={row} />
        </p>
        <p>
          <span className="font-bold">unavailable. </span>
          {row.nextStep}
        </p>
      </div>
    );
  }
  const license = row.license.state === "found" ? row.license.name : "none detected";
  return (
    <div className="space-y-2">
      <p className="font-bold">
        <Link row={row} />
      </p>
      <dl className="grid grid-cols-1 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-2 sm:gap-y-1 [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere] [&_dd]:mb-1 sm:[&_dd]:mb-0">
        <dt className="font-bold text-ink-soft">Last push</dt>
        <dd>
          {formatIsoDate(row.lastPush.date)}
          {row.lastPush.ago ? ` (${row.lastPush.ago})` : ""}
        </dd>
        <dt className="font-bold text-ink-soft">Latest release</dt>
        <dd>
          {row.release.state === "none"
            ? "none found"
            : row.release.state === "unknown"
              ? "unknown"
              : `${row.release.tag ?? "unknown tag"}, ${formatIsoDate(row.release.date)}${row.release.ago ? ` (${row.release.ago})` : ""}`}
        </dd>
        <dt className="font-bold text-ink-soft">Licence</dt>
        <dd>{license}</dd>
        <dt className="font-bold text-ink-soft">Archived</dt>
        <dd>{row.archived ? "yes" : "no"}</dd>
        <dt className="font-bold text-ink-soft">Stars</dt>
        <dd>{row.stars.toLocaleString("en-US")}</dd>
        <dt className="font-bold text-ink-soft">Forks</dt>
        <dd>{row.forks.toLocaleString("en-US")}</dd>
        <dt className="font-bold text-ink-soft">Open issues</dt>
        <dd>{row.openIssues.toLocaleString("en-US")}</dd>
        <dt className="font-bold text-ink-soft">Language</dt>
        <dd>{row.language ?? "unknown"}</dd>
        <dt className="font-bold text-ink-soft">Activity vs original</dt>
        <dd>{ALTERNATIVES_COPY.activity[row.vsOriginal.activity]}</dd>
        <dt className="font-bold text-ink-soft">Licence vs original</dt>
        <dd>{ALTERNATIVES_COPY.license[row.vsOriginal.license]}</dd>
      </dl>
      <Reasons heading={ALTERNATIVES_COPY.suitsHeading} items={row.suits} empty={ALTERNATIVES_COPY.suitsEmpty} testId="alternative-suits" />
      <Reasons heading={ALTERNATIVES_COPY.notSuitHeading} items={row.notSuit} empty={ALTERNATIVES_COPY.notSuitEmpty} testId="alternative-not-suits" />
    </div>
  );
}

function Reasons({ heading, items, empty, testId }: { heading: string; items: { id: string; text: string }[]; empty: string; testId: string }) {
  return (
    <div data-testid={testId}>
      <p className="font-bold">{heading}:</p>
      {items.length === 0 ? (
        <p className="text-ink-soft">{empty}</p>
      ) : (
        <ul className="list-disc pl-6">
          {items.map((r) => (
            <li key={r.id} data-rule={r.id}>
              {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
