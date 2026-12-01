"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { COMMUNITY_COPY, ECOSYSTEM_COPY, evidenceBadge, PLAN_COPY, SCORE_PARTS_TOGGLE, STATUS_COPY } from "@/lib/copy";
import { formatIsoDate, tombstoneYears, yearOf } from "@/lib/format";
import type { Report, ReportAutopsy } from "@/lib/report";
import type { RepoStatus } from "@/lib/status";
import { CaseFile } from "./CaseFile";
import { CommunityFixes } from "./CommunityFixes";
import { CommitReadings, DeathTimeline } from "./DeathTimeline";
import { Simulator } from "./Simulator";
import { EcosystemRecord } from "./EcosystemRecord";
import { RecoveryPlan } from "./RecoveryPlan";
import type { ReportParts } from "./reportParts";
import { Gauge } from "./Gauge";
import { GhostGuide } from "./GhostGuide";
import { DownloadButton, DownloadUnavailable, ShareButton } from "./ReportActions";
import { ReportNotices } from "./ReportNotices";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { OpenRequestContext, Section } from "./Section";
import { StatusEvidence } from "./StatusEvidence";
import { TimelineChart } from "./TimelineChart";
import { Tombstone } from "./Tombstone";
import { Typewriter } from "./Typewriter";
import { VitalSignsList } from "./VitalSignsList";

const LIST = "list-disc space-y-2 pl-6 marker:text-rust-dark [&>li]:break-words";
const LINK = "font-semibold text-rust-dark underline underline-offset-4 transition hover:brightness-125 [overflow-wrap:anywhere]";

/** The stamp color follows the verdict: rust for dead, cyan ink for alive, black ink for complete. */
const STAMP_STYLE: Record<RepoStatus, string> = {
  dead: "border-rust text-rust-dark",
  alive: "border-tab-ink text-tab-ink",
  complete: "border-ink text-ink",
};

/** The case file that opens the report. Every status uses it; only the stamp color changes. Non-dead cards stay marked calm. */
function HeaderCard({ status, tab, children }: { status: RepoStatus; tab: string; children: ReactNode }) {
  return (
    <CaseFile tab={tab} className="w-full">
      <div data-card={status === "dead" ? undefined : "calm"} className="text-center">
        {children}
      </div>
    </CaseFile>
  );
}

/** The freshest activity date from GitHub, for a dead report without the coroner's notes. */
function lastActivityDate(vitals: Report["vitals"]): string | null {
  if (vitals.activitySource === "release") return vitals.lastReleaseDate;
  if (vitals.activitySource === "merged-pr") return vitals.lastMergedPullRequestDate;
  return vitals.lastRealCommitDate;
}

/**
 * The date shown under the header. Dead uses the analyst's verified date, or the last activity on GitHub when there
 * are no coroner's notes. Alive and complete always use the last human commit, never a time of death.
 */
function headerDate(report: Report): { date: string; detail: string } {
  const { vitals, autopsy } = report;
  if (vitals.status === "dead" && autopsy) {
    const { date, reason } = autopsy.timeOfDeath;
    return { date: date === "unknown" ? "Unknown" : formatIsoDate(date), detail: reason };
  }
  if (vitals.status === "dead") {
    const last = lastActivityDate(vitals);
    return {
      date: last ? formatIsoDate(last) : "Unknown",
      detail: last ? "The date of the last activity GitHub recorded." : "GitHub recorded no activity in the samples.",
    };
  }
  return {
    date: vitals.lastRealCommitDate ? formatIsoDate(vitals.lastRealCommitDate) : "Unknown",
    detail: vitals.lastRealCommitDate ? "The date of the last human commit." : "No human commit was found in the sample.",
  };
}

/** `parts` loads the sections that arrive after the certificate. Without it (tests, saved views) they say so. */
export function DeathCertificate({ report, parts = {} }: { report: Report; parts?: ReportParts }) {
  const { vitals, autopsy } = report;
  const status = vitals.status;
  const copy = STATUS_COPY[status];
  const headingRef = useRef<HTMLHeadingElement>(null);

  // A new report replaces the loading screen, so move focus to its title.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const when = headerDate(report);
  // A jump button asks a folded card (on a phone) to open. See OpenRequestContext.
  const [request, setRequest] = useState<{ headingId: string | null; n: number }>({ headingId: null, n: 0 });
  // The summary bar shows only after the verdict has scrolled out of view, so it never repeats what is on screen.
  const heroRef = useRef<HTMLElement>(null);
  const [showBar, setShowBar] = useState(false);
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setShowBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const years =
    status === "alive" ? `Since ${yearOf(vitals.metadata.createdAt) ?? "unknown"}` : tombstoneYears(vitals.metadata.createdAt, vitals.lastRealCommitDate);

  const jump = [
    { href: "#section-signals", label: "Health" },
    ...(autopsy ? [{ href: "#section-steps", label: "The fix" }] : []),
    { href: "#section-community", label: "Community" },
    { href: "#section-ecosystem", label: "Ecosystem" },
    { href: "#section-plan", label: "Recovery plan" },
    ...(status === "dead" ? [{ href: "#simulator", label: "Simulator" }] : []),
    { href: autopsy ? "#section-alternatives" : "#section-forks", label: "More" },
  ];
  return (
    // Plan E (.kiro/specs/report-layout): cards side by side, the verdict first. The wide area breaks out of the
    // page column on a wide screen only, and every group stacks in the same order on a tablet and a phone.
    <OpenRequestContext.Provider value={request}>
    <div className="flex flex-col gap-6 sm:gap-8 xl:-mx-24" data-status={status}>
      {/* A thin copy of the verdict that follows the reader. It repeats the page, so assistive technology skips it. */}
      <div
        aria-hidden="true"
        data-testid="summary-bar"
        className={`sticky top-16 z-20 -mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-sm border-2 border-line-strong bg-paper-light px-3 py-1.5 text-sm shadow-card ${showBar ? "" : "hidden"}`}
      >
        <span className={`rounded-sm border-2 px-2 font-typewriter font-bold uppercase ${STAMP_STYLE[status]}`}>{copy.badge}</span>
        <span className="font-typewriter font-bold">
          {copy.scoreTitle} {vitals.revival.score}/100
        </span>
        <span className="text-ink-soft">
          {copy.timeLabel}: {when.date}
        </span>
      </div>
      <section ref={heroRef} aria-labelledby="report-title" data-section="header" className="flex flex-col gap-5 sm:gap-6">
        <GhostGuide section="header" status={status} />
        <ReportNotices report={report} />
        <div className="grid items-start gap-5 lg:grid-cols-[19rem_1fr]" data-testid="report-hero">
          <HeaderCard status={status} tab={`Case file \u00b7 ${status}`}>
            {/* Only dead reports get a tombstone. Complete and alive ones never do. */}
            {status === "dead" && <Tombstone owner={vitals.owner} repo={vitals.repo} years={years} className="mx-auto mb-4" />}
            <h1 id="report-title" ref={headingRef} tabIndex={-1} className="outline-none">
              <span className="block text-sm font-bold uppercase tracking-[0.3em] text-ink-soft">{copy.certificate}</span>
              <span className="mt-2 block break-words font-typewriter text-3xl font-bold">
                {vitals.owner}/{vitals.repo}
              </span>
            </h1>
            <p className="mt-3 text-lg text-ink-soft">{years}</p>
            <p
              data-testid="status-badge"
              className={`mx-auto mt-5 w-fit -rotate-2 rounded-sm border-4 border-double px-5 py-1.5 font-typewriter text-xl font-bold uppercase tracking-[0.15em] ${STAMP_STYLE[status]}`}
            >
              {copy.badge}
            </p>
          </HeaderCard>
          <div className="grid min-w-0 gap-5">
            <div
              className={`grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-[14rem_1fr]`}
              data-testid="report-verdict"
            >
              <Section id="score" compact title={copy.scoreTitle} status={status}>
                <Gauge score={vitals.revival.score} label={vitals.revival.label} title={copy.scoreTitle} />
                <details className="mt-3">
                  <summary className="cursor-pointer font-typewriter text-sm font-bold text-rust-dark underline underline-offset-4">
                    {SCORE_PARTS_TOGGLE}
                  </summary>
                  <ScoreBreakdown breakdown={vitals.revival.breakdown} activitySource={vitals.activitySource} />
                </details>
              </Section>
              {autopsy && (
                <Section id="cause" compact title={copy.causeTitle} status={status}>
                  <Typewriter key={autopsy.causeOfDeath} text={autopsy.causeOfDeath} className="font-mono text-sm leading-relaxed" />
                </Section>
              )}
              <div className={`min-w-0 rounded-sm border-2 border-line-strong bg-paper-light p-4 shadow-card ${autopsy ? "md:col-span-2" : ""}`}>
                <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">{copy.timeLabel}</p>
                <p className="font-typewriter text-2xl font-bold">
                  <span className="marked px-1">{when.date}</span>
                </p>
                <p className="mt-1 break-words text-sm text-ink-soft">{when.detail}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <p data-testid="evidence-strength" className="rounded-sm border-2 border-ink bg-paper px-3 py-1 text-sm font-bold text-ink">
                    {evidenceBadge(vitals.evidenceStrength)}
                  </p>
                  {autopsy && (
                    <p className="rounded-sm border-2 border-tab-ink bg-tab px-3 py-1 text-sm font-bold text-tab-ink">
                      Confidence: {autopsy.confidence}
                    </p>
                  )}
                </div>
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">Why the status is {status}</p>
              <ul className="mt-2 grid gap-3 md:grid-cols-3" data-testid="status-reasons">
                {vitals.statusReasons.map((reason) => (
                  <li key={reason} className="break-words border-l-4 border-rust bg-paper-light px-3 py-2 text-sm shadow-card">
                    {reason}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:gap-4">
              <ShareButton owner={vitals.owner} repo={vitals.repo} />
              {!autopsy && <DownloadUnavailable />}
            </div>
          </div>
        </div>
      </section>
      <nav aria-label="Jump to a section" className="flex flex-wrap gap-2" data-testid="jump-nav">
        {jump.map((j) => (
          <a
            key={j.href}
            href={j.href}
            onClick={() => setRequest((r) => ({ headingId: j.href.slice(1), n: r.n + 1 }))}
            className="rounded-md border-2 border-line-strong bg-paper px-4 py-1.5 font-typewriter text-sm font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2"
          >
            {j.label}
          </a>
        ))}
      </nav>
      {/* Health: three cards side by side on a wide screen, two on a tablet, one on a phone. */}
      <div className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3" data-testid="report-cards">
        <Section id="signals" collapsible compact title="Status evidence" status={status} className="md:col-span-2 xl:col-span-1">
          <StatusEvidence vitals={vitals} />
          {!autopsy && <CheckOnGitHub vitals={vitals} />}
        </Section>
        <Section id="timeline" collapsible compact title="Commits per year" status={status}>
          <TimelineChart
            data={vitals.commitsPerYear}
            sampleCommits={vitals.samples.commits}
            limitReached={vitals.samples.commitLimitReached}
          />
          <CommitReadings vitals={vitals} />
        </Section>
        <Section id="vitals" collapsible compact title="Vital signs" status={status} className="md:col-span-2 xl:col-span-1">
          <VitalSignsList vitals={vitals} />
        </Section>
      </div>
      {autopsy && (
        <div className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3" data-testid="report-fix">
          <Section id="purpose" collapsible compact title="What it was meant to do" status={status}>
            <p className="break-words">{autopsy.whatItWasMeantToDo}</p>
          </Section>
          <Section id="broke" collapsible compact title={copy.brokeTitle} status={status}>
            <ul className={LIST}>
              {autopsy.whatBrokeIt.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </Section>
          <Section id="steps" compact title={copy.stepsTitle} status={status} className="md:col-span-2 xl:col-span-1">
            <ol className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-rust-dark [&>li]:break-words">
              {autopsy.resurrectionSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="mt-5">
              <DownloadButton report={report} autopsy={autopsy} />
            </div>
          </Section>
        </div>
      )}
      <div className="grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3" data-testid="report-people">
        <Section id="forks" collapsible compact title="Living forks" status={status}>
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
                  <span className="text-ink-soft"> · last push {formatIsoDate(fork.pushedAt)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-ink-soft">
            Checked the 5 most recently pushed forks among the newest 100. Active means pushed within the last year.
          </p>
        </Section>
        <Section id="community" collapsible compact title={COMMUNITY_COPY.title} status={status}>
          <CommunityFixes load={parts.community} />
        </Section>
        <Section id="ecosystem" collapsible compact title={ECOSYSTEM_COPY.title} status={status} className="md:col-span-2 xl:col-span-1">
          <EcosystemRecord load={parts.ecosystem} />
        </Section>
      </div>
      {/* Tools: the timeline of dated facts and, for a dead project, the simulator. */}
      <div className="grid items-start gap-5 xl:grid-cols-3" data-testid="report-tools">
        <div className={status === "dead" ? "min-w-0 xl:col-span-1" : "min-w-0 xl:col-span-3"}>
          <DeathTimeline vitals={vitals} />
        </div>
        {status === "dead" && (
          <div id="simulator" className="min-w-0 scroll-mt-24 xl:col-span-2">
            <Simulator vitals={vitals} />
          </div>
        )}
      </div>
      <Section id="plan" collapsible title={PLAN_COPY.title} status={status}>
        <RecoveryPlan load={parts.plan} />
      </Section>
      {autopsy && <CoronerSections autopsy={autopsy} vitals={vitals} status={status} />}
    </div>
    </OpenRequestContext.Provider>
  );
}/** Repository link, so every claim can be checked on GitHub. */
function CheckOnGitHub({ vitals }: { vitals: Report["vitals"] }) {
  return (
    <p className="mt-4">
      Check the claims yourself:{" "}
      <a href={vitals.url} target="_blank" rel="noopener noreferrer" className={LINK}>
        {vitals.owner}/{vitals.repo} on GitHub
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}

/** The alternatives and evidence sections, which come from the coroner's notes. */
function CoronerSections({ autopsy, vitals, status }: { autopsy: ReportAutopsy; vitals: Report["vitals"]; status: RepoStatus }) {
  const verified = autopsy.modernAlternatives.filter((alt) => alt.verified);
  const unverified = autopsy.modernAlternatives.filter((alt) => !alt.verified);
  return (
    <div className="grid items-stretch gap-5 xl:grid-cols-3" data-testid="report-more">
      <Section id="alternatives" collapsible compact title="Modern alternatives" status={status}>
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
                <span className="text-ink-soft"> — {alt.oneLiner}</span>
                <span className="ml-2 rounded-sm border border-tab-ink bg-tab px-2 text-xs font-bold text-tab-ink">verified</span>
              </li>
            ))}
          </ul>
        )}
        {unverified.length > 0 && (
          <ul className="mt-3 space-y-3" data-testid="unverified-alternatives">
            {unverified.map((alt) => (
              <li key={alt.name} className="break-words">
                <span className="font-semibold">{alt.name}</span>
                <span className="text-ink-soft"> — {alt.oneLiner}</span>
                <span className="ml-2 rounded-sm border border-line-strong px-2 text-xs font-bold">unverified</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-ink-soft">
          The AI suggests these from general knowledge. Séance keeps only those it finds on GitHub as well-known public
          repositories. Unverified means GitHub search was unavailable.
        </p>
      </Section>

      <Section id="evidence" collapsible compact title="Evidence" status={status} className="xl:col-span-2">
        <ul className={LIST}>
          {autopsy.evidence.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <CheckOnGitHub vitals={vitals} />
      </Section>
    </div>
  );
}
