"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { reportPath } from "@/lib/shareLink";
import { CaseFile } from "./CaseFile";
import { GhostIcon } from "./GhostGuide";
import { HomeForm } from "./HomeForm";
import { PumpkinPatch } from "./Halloween";

const FEATURES = ["Evidence first", "No login", "Public repositories"] as const;

export function HomeScreen() {
  const router = useRouter();

  return (
    <div className="flex flex-col gap-10 sm:gap-12">
      <header>
        <p className="inline-flex items-center gap-2 rounded-sm border-2 border-line-strong bg-tab px-3 py-1 font-typewriter text-xs font-bold uppercase tracking-[0.18em] text-tab-ink">
          <GhostIcon className="size-4" />
          Digital forensic autopsy platform
        </p>
        <h1 className="mt-5 font-typewriter text-6xl font-bold tracking-tight sm:text-8xl">Séance</h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-soft sm:text-xl">
          Raise a dead repository from its grave. We read the evidence, name the cause of death, and draft a{" "}
          <span className="marked font-semibold text-ink">resurrection plan</span> you can follow.
        </p>
        <ul aria-label="What Séance offers" className="mt-6 flex flex-wrap gap-3">
          {FEATURES.map((feature) => (
            <li
              key={feature}
              className="-rotate-1 rounded-sm border-2 border-rust px-3 py-1 font-typewriter text-sm font-bold uppercase tracking-wider text-rust-dark even:rotate-1"
            >
              {feature}
            </li>
          ))}
        </ul>
        <PumpkinPatch className="mt-8" />
      </header>
      <CaseFile tab="Case intake" className="w-full max-w-xl">
        <h2 className="font-typewriter text-2xl font-bold">Open a case</h2>
        <p className="mb-6 mt-1 text-ink-soft">Which repository is on the slab?</p>
        <HomeForm onSummon={(ref) => router.push(reportPath(ref))} />
      </CaseFile>
      <p className="max-w-xl text-ink-soft">
        Own a project with a long dependency list?{" "}
        <Link href="/checkup" className="font-bold text-ink underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2">
          Run a dependency check-up
        </Link>{" "}
        and see which ones are already dead.
      </p>
      <p className="max-w-xl text-ink-soft">
        Found a dead project with parts worth keeping?{" "}
        <Link href="/rebirth" className="font-bold text-ink underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2">
          Write a rebirth brief
        </Link>{" "}
        for an AI agent to investigate.
      </p>
    </div>
  );
}
