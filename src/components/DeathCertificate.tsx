"use client";

import { useEffect, useRef } from "react";
import { formatIsoDate, tombstoneYears } from "@/lib/format";
import type { Report } from "@/lib/report";
import { Gauge } from "./Gauge";
import { GhostGuide } from "./GhostGuide";
import { DownloadButton, ShareButton } from "./ReportActions";
import { Section } from "./Section";
import { TimelineChart } from "./TimelineChart";
import { Tombstone } from "./Tombstone";
import { Typewriter } from "./Typewriter";
import { VitalSignsList } from "./VitalSignsList";

const LIST = "list-disc space-y-2 pl-6 marker:text-glow [&>li]:break-words";
const LINK = "break-all font-semibold text-glow underline underline-offset-4 hover:brightness-125";

export function DeathCertificate({ report }: { report: Report }) {
  const { vitals, autopsy } = report;
  const headingRef = useRef<HTMLHeadingElement>(null);

  // A new report replaces the loading screen, so move focus to its title.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const timeOfDeath = autopsy.timeOfDeath;
  const dateText = timeOfDeath.date === "unknown" ? "Unknown" : formatIsoDate(timeOfDeath.date);

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="report-title" data-section="header" className="flex flex-col gap-6">
        <GhostGuide section="header" />
        <Tombstone className="mx-auto w-full max-w-lg text-center">
          <h1 id="report-title" ref={headingRef} tabIndex={-1} className="outline-none">
            <span className="block text-sm uppercase tracking-[0.3em] text-bone-dim">Death Certificate</span>
            <span className="mt-2 block break-words font-serif text-3xl sm:text-4xl">
              {vitals.owner}/{vitals.repo}
            </span>
          </h1>
          <p className="mt-3 text-lg text-bone-dim">{tombstoneYears(vitals.metadata.createdAt, vitals.lastCommitDate)}</p>
        </Tombstone>
        <div className="grid gap-4 rounded-2xl border border-crypt-700 bg-crypt-900 p-5 sm:grid-cols-[1fr_auto] sm:p-6">
          <div className="min-w-0">
            <p className="text-sm text-bone-dim">Time of death</p>
            <p className="font-serif text-2xl">{dateText}</p>
            <p className="mt-1 break-words text-bone-dim">{timeOfDeath.reason}</p>
          </div>
          <p className="self-start justify-self-start rounded-full border-2 border-glow px-4 py-1 text-sm font-bold text-glow sm:justify-self-end">
            Confidence: {autopsy.confidence}
          </p>
        </div>
        <ShareButton owner={vitals.owner} repo={vitals.repo} />
      </section>

      <Section id="cause" title="Cause of death">
        <Typewriter key={autopsy.causeOfDeath} text={autopsy.causeOfDeath} className="font-mono text-base leading-relaxed" />
      </Section>

      <Section id="vitals" title="Vital signs">
        <VitalSignsList vitals={vitals} />
      </Section>

      <Section id="timeline" title="Commits per year">
        <TimelineChart
          data={vitals.commitsPerYear}
          sampleCommits={vitals.samples.commits}
          limitReached={vitals.samples.commitLimitReached}
        />
      </Section>

      <Section id="score" title="Revival Score">
        <Gauge score={vitals.revival.score} label={vitals.revival.label} />
      </Section>

      <Section id="purpose" title="What it was meant to do">
        <p className="break-words">{autopsy.whatItWasMeantToDo}</p>
      </Section>

      <Section id="broke" title="What broke it">
        <ul className={LIST}>
          {autopsy.whatBrokeIt.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>

      <Section id="steps" title="Resurrection steps">
        <ol className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-glow [&>li]:break-words">
          {autopsy.resurrectionSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="mt-5">
          <DownloadButton report={report} />
        </div>
      </Section>

      <Section id="forks" title="Living forks">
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

      <Section id="alternatives" title="Modern alternatives">
        {autopsy.modernAlternatives.length === 0 ? (
          <p>The analyst suggested no alternatives, which beats suggesting a bad one.</p>
        ) : (
          <ul className="space-y-3">
            {autopsy.modernAlternatives.map((alt) => (
              <li key={alt.name} className="break-words">
                <span className="font-semibold">{alt.name}</span>
                <span className="text-bone-dim"> — {alt.oneLiner}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-bone-dim">
          The AI suggested these from general knowledge, not from the repository data. Check them before you trust them.
        </p>
      </Section>

      <Section id="evidence" title="Evidence">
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
