"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { GhostIcon } from "./GhostGuide";
import { Pumpkin, PumpkinPatch } from "./Halloween";
import { ReportView } from "./ReportView";

/** The report route shell: persistent orientation and a deterministic way home in every report state. */
export function ReportScreen({ owner, repo }: { owner: string; repo: string }) {
  const router = useRouter();

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <nav
        aria-label="Report navigation"
        className="sticky top-3 z-30 flex min-h-12 items-center justify-between gap-3 rounded-sm border-2 border-line-strong bg-tab px-2 py-1.5 shadow-card sm:px-3"
      >
        <Link
          href="/"
          className="group inline-flex min-h-11 items-center gap-2 rounded-sm px-3 font-typewriter font-bold text-tab-ink underline decoration-2 underline-offset-4 transition hover:bg-paper-light"
        >
          <span aria-hidden="true" className="text-lg transition group-hover:-translate-x-0.5">
            ←
          </span>
          <span>Back to Séance</span>
        </Link>
        <span className="flex min-w-0 items-center gap-2 text-sm text-tab-ink" aria-label={`Report for ${owner}/${repo}`}>
          <GhostIcon className="size-6 shrink-0 dark:hidden" />
          <Pumpkin face className="hidden size-6 shrink-0 dark:block" />
          <span className="hidden font-typewriter uppercase tracking-wider sm:inline">Examining</span>
          <span className="max-w-36 truncate font-typewriter font-bold sm:max-w-64">
            {owner}/{repo}
          </span>
        </span>
      </nav>
      <ReportView owner={owner} repo={repo} onHome={() => router.replace("/")} />
      <PumpkinPatch className="mt-2 justify-center" />
    </div>
  );
}
