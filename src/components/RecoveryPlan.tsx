"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AI_REASON_COPY, ERROR_COPY, PLAN_COPY } from "@/lib/copy";
import type { EvidenceEntry } from "@/lib/evidence";
import { generatePlanJson, generatePlanMd } from "@/lib/planExport";
import { PRIORITIES, type PlanReport } from "@/lib/recoveryPlan";
import { downloadTextFile } from "./downloadFile";
import type { PartLoader } from "./reportParts";
import type { UiError } from "./reportApi";

const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";
const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-4 py-2 font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

const PRIORITY_STYLE: Record<(typeof PRIORITIES)[number], string> = {
  critical: "border-rust bg-paper-light text-rust-dark",
  high: "border-ink bg-paper text-ink",
  medium: "border-ink dark:border-line-strong bg-paper text-ink",
  low: "border-ink dark:border-line-strong bg-paper text-ink-soft",
};

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: UiError }
  | { status: "ready"; report: PlanReport };

/**
 * The recovery plan. It starts only when the user asks, because it costs an AI call. Every cited ID is shown with the
 * fact it points to. Plan text is plain text; links come from the evidence catalogue, which code built.
 */
export function RecoveryPlan({ load }: { load: PartLoader<PlanReport> | undefined }) {
  if (!load) return <p className="text-ink-soft">{PLAN_COPY.notRequested}</p>;
  return <PlanLoader load={load} />;
}

function PlanLoader({ load }: { load: PartLoader<PlanReport> }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);

  // Cancel a request that is still running when the section goes away.
  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setState({ status: "loading" });
    void load(c.signal).then((result) => {
      if (c.signal.aborted) return;
      setState(result.ok ? { status: "ready", report: result.value } : { status: "error", error: result.error });
    });
  }, [load]);

  if (state.status === "idle") {
    return (
      <div className="space-y-3">
        <p>{PLAN_COPY.intro}</p>
        <p className="text-sm text-ink-soft">{PLAN_COPY.cost}</p>
        <button type="button" onClick={start} className={BUTTON}>
          {PLAN_COPY.button}
        </button>
      </div>
    );
  }
  if (state.status === "loading") {
    return (
      <p role="status" className="font-typewriter text-ink-soft">
        {PLAN_COPY.loading}
      </p>
    );
  }
  if (state.status === "error") return <PlanError error={state.error} onRetry={start} />;
  return <PlanBody report={state.report} />;
}

function PlanError({ error, onRetry }: { error: UiError; onRetry: () => void }) {
  const copy = error.code === "AI_FAILED" && error.aiReason ? AI_REASON_COPY[error.aiReason] : ERROR_COPY[error.code];
  return (
    <div role="alert" className="space-y-3">
      <p className="font-bold">{copy.headline}</p>
      <p>
        {copy.happened} {copy.nextStep}
      </p>
      {/* "home" means asking again cannot help until the site owner acts. */}
      {copy.retry === "refetch" && (
        <button type="button" onClick={onRetry} className={BUTTON}>
          {PLAN_COPY.retry}
        </button>
      )}
    </div>
  );
}

function PlanBody({ report }: { report: PlanReport }) {
  const byId = new Map(report.catalogue.map((e) => [e.id, e]));
  const { plan } = report;

  return (
    <div className="space-y-6" data-testid="recovery-plan">
      <p className="break-words" data-testid="plan-summary">
        {plan.summary}
      </p>

      {(report.removed > 0 || report.lowered > 0) && (
        <div className="space-y-1 text-sm text-ink-soft" data-testid="plan-checks">
          {report.removed > 0 && <p>{PLAN_COPY.removed(report.removed)}</p>}
          {report.lowered > 0 && <p>{PLAN_COPY.lowered(report.lowered)}</p>}
        </div>
      )}

      <div>
        <h3 className="font-typewriter text-lg font-bold">{PLAN_COPY.actionsHeading}</h3>
        {PRIORITIES.map((priority) => {
          const actions = plan.actions.filter((a) => a.priority === priority);
          if (actions.length === 0) return null;
          return (
            <ul key={priority} className="mt-3 space-y-4" data-testid={`plan-${priority}`}>
              {actions.map((a) => (
                <li key={`${priority}-${a.title}`} className="rounded-sm border-2 border-ink dark:border-line-strong bg-paper p-4" data-priority={priority}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-sm border-2 px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${PRIORITY_STYLE[priority]}`}>
                      {PLAN_COPY.priority[priority]}
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-soft">{PLAN_COPY.area[a.area]}</span>
                  </div>
                  <p className="mt-2 break-words font-typewriter text-lg font-bold">{a.title}</p>
                  <p className="mt-1 break-words">{a.why}</p>
                  <p className="mt-3 text-sm font-bold">{PLAN_COPY.stepsLabel}</p>
                  <ol className="list-decimal space-y-1 pl-6 marker:font-bold [&>li]:break-words">
                    {a.steps.map((s, i) => (
                      <li key={`${i}-${s}`}>{s}</li>
                    ))}
                  </ol>
                  <EvidenceList ids={a.evidence} byId={byId} />
                </li>
              ))}
            </ul>
          );
        })}
      </div>

      {plan.risks.length > 0 && (
        <div>
          <h3 className="font-typewriter text-lg font-bold">{PLAN_COPY.risksHeading}</h3>
          <ul className="mt-3 space-y-3" data-testid="plan-risks">
            {plan.risks.map((r) => (
              <li key={r.risk} className="rounded-sm border-2 border-ink dark:border-line-strong bg-paper p-4">
                <p className="break-words">{r.risk}</p>
                <EvidenceList ids={r.evidence} byId={byId} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {plan.unknowns.length > 0 && (
        <div>
          <h3 className="font-typewriter text-lg font-bold">{PLAN_COPY.unknownsHeading}</h3>
          <ul className="mt-3 list-disc space-y-1 pl-6 [&>li]:break-words" data-testid="plan-unknowns">
            {plan.unknowns.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-sm text-ink-soft">{PLAN_COPY.checkedNote}</p>

      <PlanDownloads report={report} />
    </div>
  );
}

/** Two files built from the checked plan and its catalogue. Markdown text is escaped by code in planExport.ts. */
function PlanDownloads({ report }: { report: PlanReport }) {
  const [started, setStarted] = useState(false);
  const button = `${BUTTON} border-rust-dark bg-rust text-paper-light hover:bg-rust-dark hover:text-paper-light`;
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={button}
          onClick={() => {
            downloadTextFile("RECOVERY_PLAN.md", generatePlanMd(report));
            setStarted(true);
          }}
        >
          {PLAN_COPY.downloadMd}
        </button>
        <button
          type="button"
          className={BUTTON}
          onClick={() => {
            downloadTextFile("recovery-plan.json", generatePlanJson(report), "application/json;charset=utf-8");
            setStarted(true);
          }}
        >
          {PLAN_COPY.downloadJson}
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-soft">
        {started && PLAN_COPY.downloadStarted}
      </p>
    </div>
  );
}

/** Each cited ID with the fact it points to, from the catalogue code built. An ID not in it is never shown as evidence. */
function EvidenceList({ ids, byId }: { ids: readonly string[]; byId: Map<string, EvidenceEntry> }) {
  const entries = ids.flatMap((id) => byId.get(id) ?? []);
  if (entries.length === 0) return null;
  return (
    <div className="mt-3" data-testid="plan-evidence">
      <p className="text-sm font-bold">{PLAN_COPY.evidenceLabel}</p>
      <ul className="space-y-1 text-sm">
        {entries.map((e) => (
          <li key={e.id} className="break-words">
            <span className="font-mono font-bold">{e.id}</span>
            <span className="text-ink-soft"> · {e.value} </span>
            {e.url && (
              <a href={e.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                View on GitHub
                <span className="sr-only"> ({e.id}, opens in a new tab)</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
