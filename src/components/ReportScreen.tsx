"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GhostIcon } from "./GhostGuide";
import { PumpkinPatch } from "./Halloween";
import { ReportBarProvider } from "./ReportBar";
import { ReportView } from "./ReportView";

/** The report route shell: persistent orientation and a deterministic way home in every report state. */
export function ReportScreen({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();
  // The certificate fills these two places in the bar once it has a report: the verdict, and the jump buttons.
  const [summary, setSummary] = useState<HTMLElement | null>(null);
  const [chips, setChips] = useState<HTMLElement | null>(null);

  return (
    <ReportBarProvider summary={summary} chips={chips}>
      <div className="flex flex-col gap-6 sm:gap-8">
        {/* One bar, always on screen: where you are, the verdict, and the jump buttons. */}
        <nav
          aria-label="Report navigation"
          className="sticky top-3 z-30 flex flex-col xl:-mx-36 gap-1 rounded-[1.25rem] border-[length:var(--frame-width)] border-ink dark:border-line-strong bg-tab px-2 py-1.5 shadow-card sm:px-3"
        >
          <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              href="/"
              className="group inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-typewriter font-bold text-tab-ink underline decoration-2 underline-offset-4 transition hover:bg-paper-light"
            >
              <span aria-hidden="true" className="text-lg transition group-hover:-translate-x-0.5">
                ←
              </span>
              <span>Back to Séance</span>
            </Link>
            <span
              className="flex min-w-0 items-center gap-1.5 rounded-full border-2 border-ink dark:border-line-strong bg-white px-3 py-0.5 text-sm text-ink dark:border dark:bg-tab"
              aria-label={`Report for ${owner}/${repo}`}
            >
              <GhostIcon className="size-4 shrink-0" />
              <span className="max-w-36 truncate font-bold sm:max-w-64">
                {owner}/{repo}
              </span>
            </span>
            <div ref={setSummary} className="ml-auto empty:hidden" />
          </div>
          <div ref={setChips} className="overflow-x-auto pb-1 empty:hidden" />
        </nav>
        <ReportView owner={owner} repo={repo} onHome={() => router.replace("/")} />
        <PumpkinPatch className="mt-2 justify-center" />
        {/* Room under the last group, so the More button can scroll it up to the bar like every other button. */}
        <div aria-hidden="true" className="h-[28vh]" />
      </div>
    </ReportBarProvider>
  );
}
