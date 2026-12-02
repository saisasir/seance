"use client";

import { useCardMore } from "./Section";
import { useCallback, useEffect, useState } from "react";
import type { CommunityFinding, CommunityReport } from "@/lib/communityFixes";
import { COMMUNITY_COPY, ERROR_COPY } from "@/lib/copy";
import { formatIsoDate } from "@/lib/format";
import type { PartLoader } from "./reportParts";
import type { UiError } from "./reportApi";

const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";
const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-4 py-2 font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

type State = { status: "loading" } | { status: "error"; error: UiError } | { status: "ready"; report: CommunityReport };

/**
 * Open pull requests and forks with real code changes, loaded after the certificate.
 * GitHub text (titles, commit messages, names) is rendered as plain text only. Links are built by the server.
 */
export function CommunityFixes({ load }: { load: PartLoader<CommunityReport> | undefined }) {
  if (!load) return <p className="text-ink-soft">{COMMUNITY_COPY.notRequested}</p>;
  return <CommunityLoader load={load} />;
}

function CommunityLoader({ load }: { load: PartLoader<CommunityReport> }) {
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
        {COMMUNITY_COPY.loading}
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
          {COMMUNITY_COPY.retry}
        </button>
      </div>
    );
  }
  return <CommunityBody report={state.report} />;
}

function CommunityBody({ report }: { report: CommunityReport }) {
  const pulls = report.findings.filter((f) => f.kind === "pull");
  const forks = report.findings.filter((f) => f.kind === "fork");
  const { recommendation } = report;
  // The card shows the recommendation. "Show more" opens the pull requests and the forks beside it, in three columns.
  const held = (pulls.length > 0 ? 1 : 0) + (forks.length > 0 ? 1 : 0);
  const wide = useCardMore(held > 0 ? held : null);

  return (
    <div className="space-y-5" data-testid="community-fixes">
      <div className="rounded-xl border-2 border-rust bg-paper p-4" data-testid="community-recommendation" data-kind={recommendation.kind}>
        <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">Recommendation</p>
        <p className="mt-1 font-typewriter text-xl font-bold">{recommendation.title}</p>
        <p className="mt-1 break-words">{recommendation.detail}</p>
        {recommendation.basedOn.length > 0 && (
          <p className="mt-2 text-sm text-ink-soft">Based on: {recommendation.basedOn.join(", ")}</p>
        )}
      </div>

      <MaintainedForks report={report} />

      {report.findings.length === 0 && report.complete && <p className="font-bold lg:col-span-3">{COMMUNITY_COPY.emptyHeading}</p>}

      {wide && pulls.length > 0 && (
        <FindingList heading="Unmerged pull requests" findings={pulls} testId="community-pulls" />
      )}
      {wide && forks.length > 0 && <FindingList heading="Forks with code changes" findings={forks} testId="community-forks" />}

      {wide && <Checked report={report} />}
    </div>
  );
}

/** Forks that look community-maintained. Facts only: the link, the counts, the last push. The owner is not described. */
function MaintainedForks({ report }: { report: CommunityReport }) {
  const forks = report.maintainedForks;
  return (
    <div data-testid="community-maintained" data-count={forks.length}>
      <h3 className="font-typewriter text-lg font-bold">{COMMUNITY_COPY.maintainedHeading}</h3>
      {forks.length === 0 ? (
        <p className="mt-2 break-words">{report.complete ? COMMUNITY_COPY.maintainedNone : COMMUNITY_COPY.maintainedUnknown}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {forks.map((m) => (
            <li key={m.id} data-maintained={m.id} className="min-w-0 break-words rounded-xl border-2 border-ink bg-paper p-3 text-sm [overflow-wrap:anywhere] dark:border dark:border-line-strong">
              <p>
                <a href={m.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {m.fullName}
                  <span className="sr-only"> on GitHub (opens in a new tab)</span>
                </a>
              </p>
              <dl className="mt-2 grid grid-cols-1 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-2 sm:gap-y-1">
                <dt className="font-bold text-ink-soft">Commits ahead</dt>
                <dd>{m.commitsAhead} ({m.humanCommitsAhead} by people)</dd>
                <dt className="font-bold text-ink-soft">Commits behind</dt>
                <dd>{m.behindBy ?? "unknown"}</dd>
                <dt className="font-bold text-ink-soft">Last push</dt>
                <dd>{formatIsoDate(m.pushedAt)}</dd>
                <dt className="font-bold text-ink-soft">Evidence ID</dt>
                <dd className="break-all font-mono">{m.id}</dd>
              </dl>
              <p className="mt-2 break-words">{m.summary}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-soft" data-testid="community-maintained-compared">
        {COMMUNITY_COPY.maintainedCompared(report.forks.compared.length)} {COMMUNITY_COPY.maintainedRule}
      </p>
    </div>
  );
}

function FindingList({ heading, findings, testId }: { heading: string; findings: CommunityFinding[]; testId: string }) {
  return (
    <div>
      <h3 className="font-typewriter text-lg font-bold">{heading}</h3>
      <ul className="mt-3 grid grid-cols-2 items-stretch gap-3 lg:grid-cols-3" data-testid={testId}>
        {findings.map((f) => (
          <li key={f.id} data-finding={f.id} className="min-w-0 break-words rounded-xl border-2 border-ink bg-paper p-3 text-sm [overflow-wrap:anywhere] dark:border dark:border-line-strong">
            <FindingCard finding={f} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function FindingCard({ finding: f }: { finding: CommunityFinding }) {
  const label = f.kind === "pull" ? `#${f.number ?? "?"} ${f.title}` : f.title;
  const dateLabel = f.dateKind === "updated" ? "Updated" : f.dateKind === "last-commit" ? "Last commit ahead" : "Last push";
  return (
    <div className="space-y-2">
      <p className="break-words">
        <a href={f.url} target="_blank" rel="noopener noreferrer" className={LINK}>
          {label}
          <span className="sr-only"> on GitHub (opens in a new tab)</span>
        </a>
      </p>
      <dl className="grid grid-cols-1 gap-y-0.5 text-xs sm:grid-cols-[auto_1fr] sm:gap-x-2 sm:gap-y-1 [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere] [&_dd]:mb-1 sm:[&_dd]:mb-0">
        <dt className="font-bold text-ink-soft">{f.kind === "pull" ? "Opened by" : "Owner"}</dt>
        <dd className="break-words">{f.author ?? "unknown"}</dd>
        <dt className="font-bold text-ink-soft">{dateLabel}</dt>
        <dd>{formatIsoDate(f.date)}</dd>
        {f.kind === "fork" && (
          <>
            <dt className="font-bold text-ink-soft">Commits ahead</dt>
            <dd>
              {f.commitsAhead ?? "unknown"}
              {f.humanCommitsAhead !== null && f.commitsRead !== null && (
                <span className="text-ink-soft">
                  {" "}
                  ({f.humanCommitsAhead} by people among the {f.commitsRead} read)
                </span>
              )}
            </dd>
          </>
        )}
        <dt className="font-bold text-ink-soft">Evidence ID</dt>
        <dd className="break-all font-mono">{f.id}</dd>
      </dl>
      <p className="break-words">
        <span className="font-bold">What changed: </span>
        {f.whatChanged}
      </p>
      <div>
        <p className="font-bold">Why it matters:</p>
        <ul className="list-disc pl-6">
          {f.whyItMatters.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
      {f.commitMessages.length > 0 && (
        <div>
          <p className="font-bold">Latest commits ahead:</p>
          <ul className="list-disc pl-6 font-mono text-sm">
            {f.commitMessages.map((m, i) => (
              <li key={`${i}-${m}`} className="break-words">
                {m}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Checked({ report }: { report: CommunityReport }) {
  const { pulls, forks, notChecked, defaultBranch } = report;
  return (
    <div className="space-y-1 text-sm text-ink-soft" data-testid="community-checked">
      <p>
        {pulls.available
          ? `Checked the ${pulls.sampled} most recently updated open pull requests; read the files of ${pulls.checked}.`
          : COMMUNITY_COPY.pullsUnknown}
      </p>
      <p>
        {forks.compared.length > 0
          ? `Compared ${forks.compared.join(", ")} against ${report.owner}/${report.repo} on branch ${defaultBranch}.`
          : "No active fork was compared."}
      </p>
      {notChecked.length > 0 && (
        <p>
          Not checked: {notChecked.map((n) => `${n.id} (${COMMUNITY_COPY.notCheckedReason[n.reason]})`).join("; ")}.{" "}
          {COMMUNITY_COPY.notCheckedNext}
        </p>
      )}
      <p>{COMMUNITY_COPY.method}</p>
    </div>
  );
}
