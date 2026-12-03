"use client";
import { useCallback, useEffect, useId, useState } from "react";
import { ERROR_COPY, OWN_DEPS_COPY } from "@/lib/copy";
import type { OwnDependenciesReport, OwnDependencyRow } from "@/lib/ownDependencies";
import type { UiError } from "./reportApi";
import type { PartLoader } from "./reportParts";

// The repository's own dependency list, inside the ecosystem record (.kiro/specs/own-dependencies, Requirement 4).
// Every value is read from the report. A missing value says "unknown". Links come from the server, built from names.

const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";
const BUTTON =
  "min-h-11 rounded-sm border-2 border-ink bg-paper px-4 py-2 font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

type State = { status: "loading" } | { status: "error"; error: UiError } | { status: "ready"; report: OwnDependenciesReport };

export function OwnDependencies({ load }: { load: PartLoader<OwnDependenciesReport> | undefined }) {
  if (!load) return null;
  return <OwnDependenciesLoader load={load} />;
}

function OwnDependenciesLoader({ load }: { load: PartLoader<OwnDependenciesReport> }) {
  const headingId = useId();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { status: "ready", report: result.value } : { status: "error", error: result.error });
    });
    return () => controller.abort();
  }, [load, attempt]);
  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return (
    <section className="mt-5 space-y-3 border-t-2 border-dashed border-line-strong pt-4" data-testid="own-dependencies" aria-labelledby={headingId}>
      <h4 id={headingId} className="font-typewriter text-base font-bold">{OWN_DEPS_COPY.heading}</h4>
      {state.status === "loading" && (
        <p role="status" className="text-sm text-ink-soft">
          {OWN_DEPS_COPY.loading}
        </p>
      )}
      {state.status === "error" && (
        <div role="alert" className="space-y-3">
          <p className="font-bold">{ERROR_COPY[state.error.code].headline}</p>
          <button type="button" onClick={retry} className={BUTTON}>
            {OWN_DEPS_COPY.retry}
          </button>
        </div>
      )}
      {state.status === "ready" && <OwnDependenciesBody report={state.report} />}
    </section>
  );
}

function OwnDependenciesBody({ report }: { report: OwnDependenciesReport }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const messageFor = (): string | null => {
    if (report.state === "no-manifest") return OWN_DEPS_COPY.noManifest;
    if (report.state === "unreadable") return OWN_DEPS_COPY.unreadable;
    if (report.state === "unavailable") return OWN_DEPS_COPY.unavailable;
    return null;
  };
  const message = messageFor();
  return (
    <div className="space-y-3 text-sm">
      <p className="text-ink-soft">{OWN_DEPS_COPY.intro}</p>
      {message !== null && <p className="font-bold">{message}</p>}
      {message === null && (
        <>
          <p data-testid="own-dependencies-counts">{OWN_DEPS_COPY.counts(report.counts)}</p>
          {!report.complete && <p className="text-ink-soft">{OWN_DEPS_COPY.incomplete}</p>}
          {report.runtimeCount === 0 && <p className="text-ink-soft">{OWN_DEPS_COPY.noRuntime}</p>}
          {report.devCount > 0 && <p className="text-ink-soft">{OWN_DEPS_COPY.devCount(report.devCount)}</p>}
          {report.skipped > 0 && <p className="text-ink-soft">{OWN_DEPS_COPY.skipped(report.skipped)}</p>}
          {report.rows.length > 0 && (
            <>
              <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)} className={BUTTON}>
                {open ? OWN_DEPS_COPY.hide : OWN_DEPS_COPY.show} ({report.rows.length})
              </button>
              <ul id={panelId} hidden={!open} className="space-y-3">
                {report.rows.map((row) => (
                  <Row key={`${row.ecosystem}:${row.name}`} row={row} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Row({ row }: { row: OwnDependencyRow }) {
  const adv =
    row.advisories.state === "found"
      ? OWN_DEPS_COPY.advisoryLabel.found(row.advisories.count ?? 0)
      : OWN_DEPS_COPY.advisoryLabel[row.advisories.state];
  return (
    <li className="min-w-0 break-words rounded-xl border-2 border-ink bg-paper p-3 dark:border dark:border-line-strong" data-testid="own-dependency-row" data-status={row.status}>
      <p className="font-bold">
        {row.url !== null ? (
          <a href={row.url} target="_blank" rel="noopener noreferrer" className={LINK}>
            {row.name}
            <span className="sr-only"> {OWN_DEPS_COPY.linkNote}</span>
          </a>
        ) : (
          row.name
        )}{" "}
        <span className="font-normal text-ink-soft">({row.ecosystem === "PYPI" ? "PyPI" : "npm"})</span>
      </p>
      <dl className="mt-2 grid grid-cols-1 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-2">
        <dt className="font-bold text-ink-soft">{OWN_DEPS_COPY.requested}</dt>
        <dd className="break-all font-mono">{row.requested}</dd>
        <dt className="font-bold text-ink-soft">{OWN_DEPS_COPY.installed}</dt>
        <dd>{row.installed ?? OWN_DEPS_COPY.noVersion}</dd>
        <dt className="font-bold text-ink-soft">{OWN_DEPS_COPY.latest}</dt>
        <dd>{row.latest ?? OWN_DEPS_COPY.noVersion}</dd>
        <dt className="font-bold text-ink-soft">Status</dt>
        <dd>{OWN_DEPS_COPY.statusLabel[row.status]}</dd>
        <dt className="font-bold text-ink-soft">Advisories</dt>
        <dd>{adv}</dd>
      </dl>
      <p className="mt-2">{row.recommendation}</p>
    </li>
  );
}