"use client";

import { useCardMore } from "./Section";
import { useCallback, useEffect, useState } from "react";
import { ECOSYSTEM_COPY, ERROR_COPY } from "@/lib/copy";
import type { EcosystemPackage, EcosystemReport, EcosystemSignal } from "@/lib/ecosystem";
import { formatIsoDate } from "@/lib/format";
import type { UiError } from "./reportApi";
import type { PartLoader } from "./reportParts";
import { OwnDependencies } from "./OwnDependencies";
import type { OwnDependenciesReport } from "@/lib/ownDependencies";

const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";
const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-4 py-2 font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

type State = { status: "loading" } | { status: "error"; error: UiError } | { status: "ready"; report: EcosystemReport };

/**
 * What deps.dev and npm say about the packages published from this repository, loaded after the certificate.
 * Every value is read from the record. A missing value says "unknown". Links are built by the server from validated names.
 */
export function EcosystemRecord({ load, dependencies }: { load: PartLoader<EcosystemReport> | undefined; dependencies?: PartLoader<OwnDependenciesReport> }) {
  if (!load) return <p className="text-ink-soft">{ECOSYSTEM_COPY.notRequested}</p>;
  return (
    <>
      <EcosystemLoader load={load} />
      <OwnDependencies load={dependencies} />
    </>
  );
}

function EcosystemLoader({ load }: { load: PartLoader<EcosystemReport> }) {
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

  if (state.status === "loading") {
    return (
      <p role="status" className="font-typewriter text-ink-soft">
        {ECOSYSTEM_COPY.loading}
      </p>
    );
  }
  if (state.status === "error") {
    const copy = ERROR_COPY[state.error.code];
    return (
      <div role="alert" className="space-y-3">
        <p className="font-bold">{copy.headline}</p>
        <p>
          {copy.happened} {copy.nextStep}
        </p>
        <button type="button" onClick={retry} className={BUTTON}>
          {ECOSYSTEM_COPY.retry}
        </button>
      </div>
    );
  }
  return <EcosystemBody report={state.report} />;
}

function EcosystemBody({ report }: { report: EcosystemReport }) {
  const { packages, packagesMapped, sources, scorecard, scorecardSignals } = report;
  // The card shows the score and its first signal. "Show more" opens the other signals, the checks and the packages.
  const held = Math.max(0, scorecardSignals.length - 1) + (scorecard && scorecard.checks.length > 0 ? 1 : 0) + packages.length;
  const wide = useCardMore(held > 0 ? held : null);
  return (
    <div className="space-y-6" data-testid="ecosystem-record">
      <ScorecardBlock report={report} compact={!wide} />
      {sources.packages === "unavailable" && <p data-testid="ecosystem-packages-unknown">{ECOSYSTEM_COPY.packagesUnknown}</p>}
      {(sources.packages === "not-found" || (sources.packages === "answered" && packages.length === 0)) && <p data-testid="ecosystem-no-packages">{ECOSYSTEM_COPY.noPackages}</p>}
      {wide && packages.length > 0 && (
        <ul className="space-y-4" data-testid="ecosystem-packages">
          {packages.map((p) => (
            <li key={`${p.system}:${p.name}`} data-package={`${p.system}:${p.name}`} className="rounded-sm border-2 border-ink dark:border-line-strong bg-paper p-4">
              <PackageCard pkg={p} />
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-1 text-sm text-ink-soft" data-testid="ecosystem-checked">
        {wide && packagesMapped !== null && packagesMapped > packages.length && <p>{ECOSYSTEM_COPY.moreMapped(packages.length, packagesMapped)}</p>}
        {!report.complete && <p data-testid="ecosystem-incomplete">{ECOSYSTEM_COPY.incomplete}</p>}
        {wide && <p>{ECOSYSTEM_COPY.method}</p>}
      </div>
    </div>
  );
}

function ScorecardBlock({ report, compact = false }: { report: EcosystemReport; compact?: boolean }) {
  const { scorecard, scorecardSignals, sources } = report;
  return (
    <div className="rounded-sm border-2 border-rust bg-paper p-4" data-testid="ecosystem-scorecard">
      <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">OpenSSF Scorecard</p>
      {scorecard ? (
        <>
          <p className="mt-1 font-typewriter text-xl font-bold">
            {scorecard.overall === null ? "unknown" : `${scorecard.overall} of 10`}
            {scorecard.date && <span className="text-base font-normal text-ink-soft"> (measured {formatIsoDate(scorecard.date)})</span>}
          </p>
          <Signals signals={compact ? scorecardSignals.slice(0, 1) : scorecardSignals} />
          {!compact && scorecard.checks.length > 0 && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer font-bold">Individual checks</summary>
              <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                {scorecard.checks.map((c) => (
                  <li key={c.name}>
                    {c.name}: {c.score === null ? "unknown" : `${c.score} of 10`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="mt-1">{sources.scorecard === "unavailable" ? ECOSYSTEM_COPY.scorecardUnknown : ECOSYSTEM_COPY.scorecardNone}</p>
      )}
    </div>
  );
}

function Signals({ signals }: { signals: EcosystemSignal[] }) {
  if (signals.length === 0) return null;
  return (
    <ul className="mt-2 list-disc space-y-1 pl-6">
      {signals.map((s) => (
        <li key={s.id} data-signal={s.id} data-kind={s.kind}>
          <span className="font-bold">{s.kind === "concern" ? "Concern: " : "Note: "}</span>
          {s.text}
        </li>
      ))}
    </ul>
  );
}

const unknown = (value: string | number | null) => (value === null ? "unknown" : String(value));

function PackageCard({ pkg: p }: { pkg: EcosystemPackage }) {
  return (
    <div className="space-y-2">
      <p className="break-words font-typewriter text-lg font-bold">
        {p.registryUrl ? (
          <a href={p.registryUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
            {p.name}
            <span className="sr-only"> on its registry (opens in a new tab)</span>
          </a>
        ) : (
          p.name
        )}{" "}
        <span className="text-sm font-normal text-ink-soft">({p.system.toLowerCase()})</span>
      </p>
      <p className="font-bold" data-testid="ecosystem-level" data-level={p.level}>
        {ECOSYSTEM_COPY.level[p.level]}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="font-bold text-ink-soft">Latest version</dt>
        <dd className="break-words">{unknown(p.latestVersion)}</dd>
        <dt className="font-bold text-ink-soft">Published</dt>
        <dd>{p.publishedAt ? formatIsoDate(p.publishedAt) : "unknown"}</dd>
        <dt className="font-bold text-ink-soft">Licence</dt>
        <dd className="break-words">{p.licenses === null ? "unknown" : p.licenses.length === 0 ? "none listed by deps.dev" : p.licenses.join(", ")}</dd>
        <dt className="font-bold text-ink-soft">Known advisories</dt>
        <dd>{unknown(p.advisoryCount)}</dd>
        <dt className="font-bold text-ink-soft">Weekly downloads</dt>
        <dd>
          {p.weeklyDownloads !== null
            ? p.weeklyDownloads.toLocaleString("en-US")
            : p.sources.downloads === "not-applicable"
              ? "unknown (no free source for this registry)"
              : "unknown"}
        </dd>
      </dl>
      {p.deprecatedReason && <p className="break-words">Deprecation reason: {p.deprecatedReason}</p>}
      <Signals signals={p.signals} />
      {p.advisories.length > 0 && (
        <div>
          <p className="font-bold">Advisories{p.advisoryCount !== null && p.advisoryCount > p.advisories.length ? ` (first ${p.advisories.length} of ${p.advisoryCount})` : ""}:</p>
          <ul className="list-disc pl-6">
            {p.advisories.map((a) => (
              <li key={a.id} className="break-words">
                <a href={a.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {a.id}
                  <span className="sr-only"> on OSV (opens in a new tab)</span>
                </a>
                {a.title ? `: ${a.title}` : ""}
                {a.severity !== null ? ` (severity ${a.severity} of 10)` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
