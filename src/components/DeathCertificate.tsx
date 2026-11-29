"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { STATUS_COPY } from "@/lib/copy";
import { formatIsoDate, tombstoneYears, yearOf } from "@/lib/format";
import type { Report } from "@/lib/report";
import type { RepoStatus } from "@/lib/status";
import { Gauge } from "./Gauge";
import { GhostGuide } from "./GhostGuide";
import { DownloadButton, ShareButton } from "./ReportActions";
import { ReportNotices } from "./ReportNotices";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { Section } from "./Section";
import { TimelineChart } from "./TimelineChart";
import { Tombstone } from "./Tombstone";
import { Typewriter } from "./Typewriter";
import { VitalSignsList } from "./VitalSignsList";

const LIST = "list-disc space-y-2 pl-6 marker:text-glow [&>li]:break-words";
const LINK = "break-all font-semibold text-glow underline underline-offset-4 hover:brightness-125";

/** Dead projects get a tombstone. Complete and alive ones get a calm card with the green accent. */
function HeaderCard({ status, children }: { status: RepoStatus; children: ReactNode }) {
  if (status === "dead") return <Tombstone className="mx-auto w-full max-w-lg text-center">{children}</Tombstone>;
  return (
    <div
      data-card="calm"
      className="mx-auto w-full max-w-lg rounded-2xl border-4 border-double border-glow bg-crypt-900 px-5 py-10 text-center shadow-glow sm:px-10"
    >
      {children}
    </div>
  );
}

/** The date shown under the header. Dead uses the analyst's verified date, the others use GitHub's. */
function headerDate(report: Report): { date: string; detail: string } {
  const { vitals, autopsy } = report;
  if (vitals.status === "dead") {
    const { date, reason } = autopsy.timeOfDeath;
    return { date: date === "unknown" ? "Unknown" : formatIsoDate(date), detail: reason };
  }
  return {
    date: vitals.lastRealCommitDate ? formatIsoDate(vitals.lastRealCommitDate) : "Unknown",
    detail: vitals.lastRealCommitDate ? "The date of the last human commit." : "No human commit was found in the sample.",
  };
}

export function DeathCertificate({ report }: { report: Report }) {
  const { vitals, autopsy } = report;
  const status = vitals.status;
  const copy = STATUS_COPY[status];
  const headingRef = useRef<HTMLHeadingElement>(null);

  // A new report replaces the loading screen, so move focus to its title.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const when = headerDate(report);
  const verified = autopsy.modernAlternatives.filter((alt) => alt.verified);
  const unverified = autopsy.modernAlternatives.filter((alt) => !alt.verified);
  const years =
    status === "alive" ? `Since ${yearOf(vitals.metadata.createdAt) ?? "unknown"}` : tombstoneYears(vitals.metadata.createdAt, vitals.lastRealCommitDate);

  return (
    <div className="flex flex-col gap-6" data-status={status}>
      <section aria-labelledby="report-title" data-section="header" className="flex flex-col gap-6">
        <GhostGuide section="header" status={status} />
        <ReportNotices report={report} />
        <HeaderCard status={status}>
          <h1 id="report-title" ref={headingRef} tabIndex={-1} className="outline-none">
            <span className="block text-sm uppercase tracking-[0.3em] text-bone-dim">{copy.certificate}</span>
            <span className="mt-2 block break-words font-serif text-3xl sm:text-4xl">
              {vitals.owner}/{vitals.repo}
            </span>
          </h1>
          <p className="mt-3 text-lg text-bone-dim">{years}</p>
        </HeaderCard>
        <div className="grid gap-4 rounded-2xl border border-crypt-700 bg-crypt-900 p-5 sm:grid-cols-[1fr_auto] sm:p-6">
          <div className="min-w-0">
            <p className="text-sm text-bone-dim">{copy.timeLabel}</p>
            <p className="font-serif text-2xl">{when.date}</p>
            <p className="mt-1 break-words text-bone-dim">{when.detail}</p>
          </div>
          <div className="flex flex-wrap gap-2 self-start sm:flex-col sm:items-end">
            <p
              data-testid="status-badge"
              className={`rounded-full border-2 px-4 py-1 text-sm font-bold ${status === "dead" ? "border-bone-dim text-bone" : "border-glow text-glow"}`}
            >
              {copy.badge}
            </p>
            <p className="rounded-full border-2 border-glow px-4 py-1 text-sm font-bold text-glow">
              Confidence: {autopsy.confidence}
            </p>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <p className="text-sm text-bone-dim">Why the status is {status}</p>
            <ul className={`${LIST} mt-2`} data-testid="status-reasons">
              {vitals.statusReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        </div>
        <ShareButton owner={vitals.owner} repo={vitals.repo} />
      </section>

      <Section id="cause" title={copy.causeTitle} status={status}>
        <Typewriter key={autopsy.causeOfDeath} text={autopsy.causeOfDeath} className="font-mono text-base leading-relaxed" />
      </Section>

      <Section id="vitals" title="Vital signs" status={status}>
        <VitalSignsList vitals={vitals} />
      </Section>

      <Section id="timeline" title="Commits per year" status={status}>
        <TimelineChart
          data={vitals.commitsPerYear}
          sampleCommits={vitals.samples.commits}
          limitReached={vitals.samples.commitLimitReached}
        />
      </Section>

      <Section id="score" title={copy.scoreTitle} status={status}>
        <Gauge score={vitals.revival.score} label={vitals.revival.label} title={copy.scoreTitle} />
        <ScoreBreakdown breakdown={vitals.revival.breakdown} />
      </Section>

      <Section id="purpose" title="What it was meant to do" status={status}>
        <p className="break-words">{autopsy.whatItWasMeantToDo}</p>
      </Section>

      <Section id="broke" title={copy.brokeTitle} status={status}>
        <ul className={LIST}>
          {autopsy.whatBrokeIt.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section id="steps" title={copy.stepsTitle} status={status}>
        <ol className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-glow [&>li]:break-words">
          {autopsy.resurrectionSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="mt-5">
          <DownloadButton report={report} />
        </div>
      </Section>

      <Section id="forks" title="Living forks" status={status}>
        {vitals.activeForks.length === 0 ? (
          <p>No fork pushed in the last year turned up in the sample. Nobody is carrying the torch, as far as we can see.</p>
        ) : (
          <ul className="space-y-2">
            {vitals.activeForks.map((fork) => (
              <li key={fork.fullName} className="break-words">
                <a href={fork.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {fork.fullName}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <span className="text-bone-dim"> · last push {formatIsoDate(fork.pushedAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-bone-dim">
          Checked the 5 most recently pushed forks among the newest 100. Active means pushed within the last year.
        </p>
      </Section>

      <Section id="alternatives" title="Modern alternatives" status={status}>
        {verified.length === 0 ? (
          <p>No verified alternatives found.</p>
        ) : (
          <ul className="space-y-3" data-testid="verified-alternatives">
            {verified.map((alt) => (
              <li key={alt.name} className="break-words">
                {alt.url ? (
                  <a href={alt.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                    {alt.name}
                    <span className="sr-only"> on GitHub (opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="font-semibold">{alt.name}</span>
                )}
                <span className="text-bone-dim"> — {alt.oneLiner}</span>
                <span className="ml-2 rounded-full border border-glow px-2 text-xs font-bold text-glow">verified</span>
              </li>
            ))}
          </ul>
        )}
        {unverified.length > 0 && (
          <ul className="mt-3 space-y-3" data-testid="unverified-alternatives">
            {unverified.map((alt) => (
              <li key={alt.name} className="break-words">
                <span className="font-semibold">{alt.name}</span>
                <span className="text-bone-dim"> — {alt.oneLiner}</span>
                <span className="ml-2 rounded-full border border-bone-dim px-2 text-xs font-bold">unverified</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-bone-dim">
          The AI suggests these from general knowledge. Séance keeps only those it finds on GitHub as well-known public
          repositories. Unverified means GitHub search was unavailable.
        </p>
      </Section>

      <Section id="evidence" title="Evidence" status={status}>
        <ul className={LIST}>
          {autopsy.evidence.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-4">
          Check the claims yourself:{" "}
          <a href={vitals.url} target="_blank" rel="noopener noreferrer" className={LINK}>
            {vitals.owner}/{vitals.repo} on GitHub
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
      </Section>
    </div>
  );
}
