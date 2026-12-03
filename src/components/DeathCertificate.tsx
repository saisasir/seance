"use client";

import { MoreList } from "./MoreList";
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { COMMUNITY_COPY, ECOSYSTEM_COPY, evidenceBadge, PLAN_COPY, SCORE_PARTS_TOGGLE, STATUS_COPY } from "@/lib/copy";
import { formatIsoDate, formatShortDate, tombstoneYears, yearOf } from "@/lib/format";
import type { Report, ReportAutopsy } from "@/lib/report";
import type { RepoStatus } from "@/lib/status";
import { AlternativesCompare } from "./AlternativesCompare";
import { CaseFile } from "./CaseFile";
import { CommunityFixes } from "./CommunityFixes";
import { CODE_STUDY_COPY, CodeStudy } from "./CodeStudy";
import { CommitReadings, DeathTimeline } from "./DeathTimeline";
import { Simulator } from "./Simulator";
import { EcosystemRecord } from "./EcosystemRecord";
import { RecoveryPlan } from "./RecoveryPlan";
import type { ReportParts } from "./reportParts";
import { usePart } from "./usePart";
import { Gauge } from "./Gauge";
import { GhostGuide } from "./GhostGuide";
import { DownloadButton, DownloadUnavailable, FullReportDownloads, ShareButton } from "./ReportActions";
import { ReportNotices } from "./ReportNotices";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { Group } from "./Group";
import { BarSlotsContext, JumpBar } from "./ReportBar";
import { MoreFrame, OpenCardContext, Section, useCardMore } from "./Section";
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
  // The timeline and the simulator read parts that other cards load too. The loaders are shared, so there is one request each.
  const releases = usePart(parts.timeline);
  const ecosystemPart = usePart(parts.ecosystem);
  const communityPart = usePart(parts.community);
  // The simulator hides what is still loading, and says "unavailable" for a part that failed. It never assumes it is fine.
  const ecosystemForSim = ecosystemPart.status === "ready" ? ecosystemPart.value : ecosystemPart.status === "error" ? ("unavailable" as const) : undefined;
  const communityForSim = communityPart.status === "ready" ? communityPart.value : communityPart.status === "error" ? ("unavailable" as const) : undefined;
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A new report replaces the loading screen, so move focus to its title.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const when = headerDate(report);
  const years =
    status === "alive" ? `Since ${yearOf(vitals.metadata.createdAt) ?? "unknown"}` : tombstoneYears(vitals.metadata.createdAt, vitals.lastRealCommitDate);
  // Only one card is open across its row at a time.
  const [openId, setOpenId] = useState<string | null>(null);
  const openGroup = useMemo(() => ({ openId, setOpenId }), [openId]);
  const slots = useContext(BarSlotsContext);
  const jump = [
    { href: "#report-hero", label: "Overview" },
    { href: "#group-panel-health", label: "Health" },
    ...(autopsy ? [{ href: "#group-panel-fix", label: "The fix" }] : []),
    { href: "#section-community", label: "Community" },
    { href: "#section-ecosystem", label: "Ecosystem" },
    { href: "#section-plan", label: "Recovery plan" },
    ...(status === "dead" ? [{ href: "#simulator", label: "Simulator" }] : []),
    ...(autopsy ? [{ href: "#section-alternatives", label: "More" }] : []),
  ];
  // The status and the score, and the jump buttons, live in the bar the report page keeps on screen.
  const summary = (
    <div data-testid="summary-bar" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tab-ink">
      <span className={`rounded-lg border-2 bg-paper-light px-2 font-typewriter text-xs font-bold uppercase ${STAMP_STYLE[status]}`}>{copy.badge}</span>
      <span className="font-typewriter font-bold">
        {copy.scoreTitle} {vitals.revival.score}/100
      </span>
      <span className="hidden sm:inline">
        {copy.timeLabel}: {when.date}
      </span>
    </div>
  );
  const chips = <JumpBar links={jump} />;
  return (
    // Plan G (.kiro/specs/report-layout): grouped panels, the verdict first, the same order in light and dark mode.
    // The wide area breaks out of the page column on a wide screen only.
        <OpenCardContext.Provider value={openGroup}>
    {slots?.summary && createPortal(summary, slots.summary)}
    {slots ? slots.chips && createPortal(chips, slots.chips) : chips}
    <div className="flex flex-col gap-6 sm:gap-8 xl:-mx-36" data-status={status}>
      <section aria-labelledby="report-title" data-section="header" className="flex flex-col gap-5 sm:gap-6">
        <ReportNotices report={report} />
        <div id="report-hero" className="grid scroll-mt-40 items-stretch gap-5 lg:grid-cols-[19rem_1fr]" data-testid="report-hero">
          <HeaderCard status={status} tab={`Case file \u00b7 ${status}`}>
            {/* Only dead reports get a tombstone. Complete and alive ones never do. */}
            {status === "dead" && <Tombstone owner={vitals.owner} repo={vitals.repo} years={years} className="mx-auto mb-4" />}
            <h1 id="report-title" ref={headingRef} tabIndex={-1} className="shadow-none outline-none">
              <span className="block text-sm font-bold uppercase tracking-[0.3em] text-ink-soft">{copy.certificate}</span>
              <span className="mt-2 block break-words font-typewriter text-3xl font-bold">
                {vitals.owner}/{vitals.repo}
              </span>
            </h1>
            <p className="mt-3 text-lg text-ink-soft">{years}</p>
            <p
              data-testid="status-badge"
              className={`mx-auto mt-5 w-fit -rotate-2 rounded-lg border-4 border-double px-5 py-1.5 font-typewriter text-xl font-bold uppercase tracking-[0.15em] ${STAMP_STYLE[status]}`}
            >
              {copy.badge}
            </p>
            <div className="mt-5 flex justify-center">
              <GhostGuide section="header" status={status} compact />
            </div>
          </HeaderCard>
          <div className="grid min-w-0 gap-5">
            <div className="grid items-stretch gap-5 grid-cols-2 lg:grid-cols-3" data-testid="report-verdict">
              <Section id="score" own tone="yellow" guide={false} moreLabel={SCORE_PARTS_TOGGLE} title={copy.scoreTitle} status={status} compact className="lg:-rotate-[1.2deg]">
                <ScoreBody vitals={vitals} title={copy.scoreTitle} />
              </Section>
              {autopsy && (
                <Section id="cause" tone="lavender" guide={false} expandable previewHeight={128} title={copy.causeTitle} status={status} compact className="lg:rotate-[0.8deg]">
                  <Typewriter key={autopsy.causeOfDeath} text={autopsy.causeOfDeath} className="font-mono text-sm leading-relaxed" />
                </Section>
              )}
              <MoreFrame
                testId="time-of-death"
                background="bg-[#bfe8c8] dark:bg-paper-light"
                className={`lg:-rotate-[0.5deg] ${autopsy ? "col-span-2 lg:col-span-1" : "lg:col-span-2"}`}
                wideClassName="col-span-full lg:-rotate-[0.5deg]"
              >
                <TimeBody label={copy.timeLabel} date={when.date} detail={when.detail} strength={evidenceBadge(vitals.evidenceStrength)} confidence={autopsy?.confidence ?? null} />
              </MoreFrame>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">Why the status is {status}</p>
              <ul className="mt-2 grid gap-3 md:grid-cols-3" data-testid="status-reasons">
                {vitals.statusReasons.map((reason) => (
                  <li key={reason} className="break-words rounded-xl border-[length:var(--frame-width)] border-ink dark:border-line-strong border-l-[8px] border-l-rust bg-paper-light px-3 py-2 text-sm shadow-card">
                    {reason}
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:gap-4">
              <ShareButton owner={vitals.owner} repo={vitals.repo} />
              <FullReportDownloads report={report} />
              {!autopsy && <DownloadUnavailable />}
            </div>
          </div>
        </div>
      </section>      {/* Three cards side by side on a wide screen, two on a tablet, one on a phone. The same order in both color modes. */}
      <Group id="health" title="Health">
      <div className="grid items-stretch gap-3 sm:gap-5 grid-cols-2 xl:grid-cols-3" data-testid="report-cards">
        <Section id="signals" own compact title="Status evidence" status={status}>
          <StatusEvidence vitals={vitals} />
          {!autopsy && <CheckOnGitHub vitals={vitals} />}
        </Section>
        <Section id="timeline" expandable compact title="Commits per year" status={status}>
          <TimelineChart
            data={vitals.commitsPerYear}
            sampleCommits={vitals.samples.commits}
            limitReached={vitals.samples.commitLimitReached}
          />
          <CommitReadings vitals={vitals} />
        </Section>
        <Section id="vitals" own compact title="Vital signs" status={status} className="col-span-2 xl:col-span-1">
          <VitalSignsList vitals={vitals} />
        </Section>
      </div>
      </Group>
      {autopsy && (
        <Group id="fix" title="The fix">
        <div className="grid items-stretch gap-3 sm:gap-5 grid-cols-2 xl:grid-cols-3" data-testid="report-fix">
          <Section id="purpose" expandable compact title="What it was meant to do" status={status}>
            <p className="break-words">{autopsy.whatItWasMeantToDo}</p>
          </Section>
          <Section id="broke" own compact title={copy.brokeTitle} status={status}>
            <MoreList
              items={autopsy.whatBrokeIt}
              first={2}
              keyOf={(item) => item}
              render={(item) => item}
              className={LIST}
              wideClassName="md:columns-2 md:gap-x-10 xl:columns-3 [&>li]:break-inside-avoid"
            />
          </Section>
          <Section id="steps" own compact title={copy.stepsTitle} status={status} className="col-span-2 xl:col-span-1">
            <MoreList
              ordered
              items={autopsy.resurrectionSteps}
              first={2}
              keyOf={(step) => step}
              render={(step) => step}
              className="list-decimal space-y-2 pl-6 marker:font-bold marker:text-rust-dark [&>li]:break-words"
              wideClassName="md:columns-2 md:gap-x-10 xl:columns-3 [&>li]:break-inside-avoid"
            />
            <div className="mt-5">
              <DownloadButton report={report} autopsy={autopsy} />
            </div>
          </Section>
        </div>
        </Group>
      )}
      <Group id="people" title="People & packages">
      <div className="grid items-stretch gap-3 sm:gap-5 grid-cols-2 xl:grid-cols-3" data-testid="report-people">
        <Section id="forks" own compact title="Living forks" status={status}>
          <ForksList forks={vitals.activeForks} />
        </Section>
        <Section id="ecosystem" own compact title={ECOSYSTEM_COPY.title} status={status}>
          <EcosystemRecord load={parts.ecosystem} dependencies={parts.dependencies} />
        </Section>
        <Section id="plan" expandable compact title={PLAN_COPY.title} status={status} className="col-span-2 xl:col-span-1">
          <RecoveryPlan load={parts.plan} />
        </Section>
        <Section id="community" own compact title={COMMUNITY_COPY.title} status={status} className="col-span-2 xl:col-span-3">
          <CommunityFixes load={parts.community} />
        </Section>
        <Section id="code" own compact title={CODE_STUDY_COPY.title} status={status} className="col-span-2 xl:col-span-3">
          <CodeStudy load={parts.code} loadMore={parts.codeMore} />
        </Section>
      </div>
      </Group>
      {/* Tools: the timeline of dated facts and, for a dead project, the simulator. */}
      <Group id="tools" title="Tools">
      <div className="grid items-stretch gap-5 xl:grid-cols-3" data-testid="report-tools">
        <DeathTimeline
          vitals={vitals}
          releases={releases}
          className={status === "dead" ? "xl:col-span-1" : "xl:col-span-3"}
          wideClassName="col-span-full xl:col-span-3"
        />
        {status === "dead" && (
          <div id="simulator" className="min-w-0 scroll-mt-40 xl:col-span-2">
            <Simulator vitals={vitals} ecosystem={ecosystemForSim} community={communityForSim} wideClassName="" />
          </div>
        )}
      </div>
      </Group>
      {autopsy && <CoronerSections autopsy={autopsy} vitals={vitals} status={status} parts={parts} />}
    </div>
    </OpenCardContext.Provider>
  );
}/** The score tile: the number and its label, and the seven parts of the score when the tile opens. */
function ScoreBody({ vitals, title }: { vitals: Report["vitals"]; title: string }) {
  const wide = useCardMore(0);
  return (
    <>
      <Gauge compact score={vitals.revival.score} label={vitals.revival.label} title={title} />
      {wide && (
        <div className="mt-3">
          <ScoreBreakdown breakdown={vitals.revival.breakdown} activitySource={vitals.activitySource} />
        </div>
      )}
    </>
  );
}
/** The time-of-death tile: the date and the two strength badges, and the explanation when the tile opens. */
function TimeBody({ label, date, detail, strength, confidence }: { label: string; date: string; detail: string; strength: string; confidence: string | null }) {
  const wide = useCardMore(0);
  return (
    <>
      <div>
        <p className="text-sm font-bold uppercase tracking-wider text-ink-soft">{label}</p>
        <p className="font-typewriter text-xl font-bold">{date}</p>
        {/* Cut from view, not from the page: a screen reader still reads it, and it opens with the tile. */}
        <p className={wide ? "mt-1 break-words text-sm text-ink-soft" : "sr-only"}>{detail}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <p data-testid="evidence-strength" className="rounded-lg border-2 border-ink bg-paper px-3 py-1 text-sm font-bold text-ink dark:border dark:border-line-strong">
          {strength}
        </p>
        {confidence !== null && (
          <p className="rounded-lg border-2 border-tab-ink bg-tab px-3 py-1 text-sm font-bold text-tab-ink">Confidence: {confidence}</p>
        )}
      </div>
    </>
  );
}
/** The forks pushed in the last year: three as one-line rows, all of them with the full date when the card opens. */
function ForksList({ forks }: { forks: Report["vitals"]["activeForks"] }) {
  const wide = useCardMore(forks.length > 3 ? forks.length - 3 : null);
  if (forks.length === 0) {
    return (
      <>
        <p>No fork pushed in the last year turned up in the sample. Nobody is carrying the torch, as far as we can see.</p>
        <p className="mt-3 text-sm text-ink-soft">Checked the 5 most recently pushed forks among the newest 100. Active means pushed within the last year.</p>
      </>
    );
  }
  return (
    <>
      <ul className={wide ? "grid gap-x-10 md:grid-cols-2 xl:grid-cols-3" : ""}>
        {(wide ? forks : forks.slice(0, 3)).map((fork) => (
          <li key={fork.fullName} className="flex items-center justify-between gap-2 border-b-2 border-dashed border-line py-1.5 last:border-b-0">
            <a href={fork.url} target="_blank" rel="noopener noreferrer" className={`min-w-0 break-words ${LINK}`}>
              {fork.fullName}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <span aria-hidden="true" className="shrink-0 rounded-full border-2 border-ink bg-white px-2.5 text-xs font-bold dark:border dark:border-line-strong dark:bg-transparent">
              {formatShortDate(fork.pushedAt)}
            </span>
            <span className="sr-only">last push {formatIsoDate(fork.pushedAt)}</span>
          </li>
        ))}
      </ul>
      {wide && (
        <p className="mt-3 text-sm text-ink-soft">Checked the 5 most recently pushed forks among the newest 100. Active means pushed within the last year.</p>
      )}
    </>
  );
}
/** Repository link, so every claim can be checked on GitHub. */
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
function CoronerSections({ autopsy, vitals, status, parts }: { autopsy: ReportAutopsy; vitals: Report["vitals"]; status: RepoStatus; parts: ReportParts }) {
  const verified = autopsy.modernAlternatives.filter((alt) => alt.verified);
  const unverified = autopsy.modernAlternatives.filter((alt) => !alt.verified);
  return (
    <Group id="more" title="More">
    <div className="grid grid-cols-2 items-stretch gap-3 sm:gap-5 xl:grid-cols-3" data-testid="report-more">
      <Section id="alternatives" own compact title="Modern alternatives" status={status}>
        <AlternativesBody verified={verified} unverified={unverified} parts={parts} />
      </Section>

      <Section id="evidence" own compact title="Evidence" status={status} className="xl:col-span-2">
        <MoreList
          items={autopsy.evidence}
          first={3}
          keyOf={(item) => item}
          render={(item) => item}
          className={LIST}
          wideClassName="md:columns-2 md:gap-x-10 xl:columns-3 [&>li]:break-inside-avoid"
        />
        <CheckOnGitHub vitals={vitals} />
      </Section>
    </div>
    </Group>
  );
}

/** Each alternative is a name and a pill. What each one does opens with the card. */
function AlternativesBody({ verified, unverified, parts }: { verified: ReportAutopsy["modernAlternatives"]; unverified: ReportAutopsy["modernAlternatives"]; parts: ReportParts }) {
  const wide = useCardMore(0);
  return (
    <>
      {verified.length === 0 ? (
        <p>No verified alternatives found. GitHub search did not confirm any suggested alternative for this project.</p>
      ) : (
        <ul data-testid="verified-alternatives">
          {verified.map((alt) => (
            <li key={alt.name} className="break-words border-b-2 border-dashed border-line py-1.5 last:border-b-0">
              <div className="flex items-center justify-between gap-2">
                {alt.url ? (
                  <a href={alt.url} target="_blank" rel="noopener noreferrer" className={`font-bold ${LINK}`}>
                    {alt.name}
                    <span className="sr-only"> on GitHub (opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="font-semibold">{alt.name}</span>
                )}
                <span className="shrink-0 rounded-full border-2 border-ink bg-white px-2.5 text-xs font-bold dark:border dark:border-line-strong dark:bg-transparent">verified</span>
              </div>
              <p className={wide ? "mt-0.5 text-ink-soft" : "sr-only"}>{alt.oneLiner}</p>
            </li>
          ))}
        </ul>
      )}
      {unverified.length > 0 && (
        <ul className="mt-3" data-testid="unverified-alternatives">
          {unverified.map((alt) => (
            <li key={alt.name} className="break-words border-b-2 border-dashed border-line py-1.5 last:border-b-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">{alt.name}</span>
                <span className="shrink-0 rounded-full border-2 border-ink px-2.5 text-xs font-bold dark:border dark:border-line-strong">unverified</span>
              </div>
              <p className={wide ? "mt-0.5 text-ink-soft" : "sr-only"}>{alt.oneLiner}</p>
            </li>
          ))}
        </ul>
      )}
      {verified.some((alt) => alt.url) && <AlternativesCompare load={parts.alternatives} show={wide} />}
      <p className="mt-3 text-xs text-ink-soft">
        The AI suggests these from general knowledge. S&eacute;ance keeps only those it finds on GitHub as well-known public
        repositories. Unverified means GitHub search was unavailable.
      </p>
    </>
  );
}