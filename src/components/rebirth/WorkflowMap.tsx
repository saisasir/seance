"use client";
import { useEffect, useId, useState, type CSSProperties } from "react";
import type { OwnDependenciesReport } from "@/lib/ownDependencies";
import { licenseState } from "@/lib/rebirth/prompt";
import { dependencyNames } from "@/lib/rebirth/realFacts";
import { CONDITION_LABELS, REBIRTH_STAGES, REUSE_RECOMMENDATIONS, type RebirthStage } from "@/lib/rebirth/stages";
import {
  MAP_BACK,
  MAP_HEADING,
  MAP_KEY_AI,
  MAP_KEY_LABEL,
  MAP_KEY_SEANCE,
  MAP_KEY_YOU,
  MAP_KINDS_NOTE,
  MAP_NEXT,
  MAP_NOTE,
  MAP_NO_REPO,
  MAP_NO_RESULT,
  MAP_PLANNED_LABEL,
  MAP_REPLAY,
  MAP_REPLAY_LABEL,
  MAP_SWIPE,
  MAP_TOUR,
  MAP_TOUR_PAUSE,
  MAP_VIEW_JOURNEY,
  MAP_VIEW_LABEL,
  MAP_VIEW_LANES,
  mapLiveText,
  mapTourNote,
} from "@/lib/rebirthCopy";
import type { VitalSigns } from "@/lib/schemas";
import { useReducedMotion } from "../useReducedMotion";
import "./rebirth.css";
import { GhostTrack } from "./workflow/GhostTrack";
import { Lanes } from "./workflow/Lanes";
import { SceneArchaeology, SceneAssets, SceneBlueprint, SceneCondition, SceneMatching, SceneResearch, SceneSelected } from "./workflow/scenes";
import { ScoringScene } from "./workflow/ScoringScene";

// The workflow map (.kiro/specs/rebirth-prompt). It draws the planned workflow from the same stage list the prompt uses.
// It has no data for a finding, a score value or a progress state, so it cannot show one. The tour explains stages. It
// runs nothing, and its timer is not analysis progress.

const LAST = REBIRTH_STAGES.length - 1;
const TOUR_STEP_MS = 5200;
const BUTTON =
  "min-h-10 rounded-sm border-2 border-ink bg-paper-light px-3 py-1.5 font-typewriter text-xs font-bold uppercase tracking-wider text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2 active:translate-y-px disabled:opacity-45 disabled:shadow-none";

const day = (iso: string | null): string => (iso === null ? "Unknown" : iso.slice(0, 10));

function RepoFacts({ vitals }: { vitals: VitalSigns | null }) {
  if (vitals === null) return <p className="text-sm text-ink-soft">{MAP_NO_REPO}</p>;
  const state = licenseState(vitals.metadata.license);
  const license = state === "known" ? (vitals.metadata.license?.spdxId ?? "Unknown") : state === "none" ? "None found by GitHub" : "Unidentified by GitHub";
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      <li>
        Repository: {vitals.owner}/{vitals.repo}
      </li>
      <li>Stars (current count): {vitals.metadata.stars}</li>
      <li>Forks (current count): {vitals.metadata.forks}</li>
      <li>Last pushed: {day(vitals.metadata.pushedAt)}</li>
      <li>Archived: {vitals.archived ? "Yes" : "No"}</li>
      <li>License: {license}</li>
    </ul>
  );
}

function Chips({ items, label }: { items: readonly string[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item} className="rounded-sm border-2 border-dashed border-line-strong bg-paper px-2 py-0.5 text-xs">
          {item}
        </li>
      ))}
    </ul>
  );
}

function List({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <h4 className="font-typewriter text-sm font-bold uppercase tracking-wider text-ink-soft">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Stage 3: the package names Séance itself read from the root manifest, so the reader sees which real file was opened. */
function DependencyList({ vitals, dependencies }: { vitals: VitalSigns | null; dependencies: OwnDependenciesReport | null }) {
  if (vitals === null) return null;
  const read = dependencyNames(dependencies);
  if (read === null) {
    const text =
      dependencies === null
        ? "Séance has not read the dependency files for this repository. Load the repository again to retry."
        : dependencies.state === "no-manifest"
          ? "Séance found no package.json, package-lock.json, requirements.txt or pyproject.toml at the repository root."
          : dependencies.state === "unreadable"
            ? "A dependency file exists at the root, but Séance could not read it. Open it on GitHub to read it yourself."
            : "Unknown. GitHub did not answer when Séance asked for the dependency files. Load the repository again to retry.";
    return <p className="text-sm text-ink-soft">{text}</p>;
  }
  return (
    <div>
      <h4 className="font-typewriter text-sm font-bold uppercase tracking-wider text-ink-soft">Dependencies Séance read</h4>
      <p className="mt-1 text-sm text-ink-soft">
        From the root {dependencies?.format ?? "manifest"}. Séance read no source code.
      </p>
      {read.names.length === 0 && (
        <p className="mt-2 text-sm">
          No runtime packages are declared. {dependencies?.devCount ?? 0} dev packages are counted, not listed.
        </p>
      )}
      <ul aria-label="Declared runtime dependencies" className={`mt-2 flex flex-wrap gap-2 ${read.names.length === 0 ? "hidden" : ""}`}>
        {read.names.map((name) => (
          <li key={name} className="rounded-sm border-2 border-dashed border-line-strong bg-paper px-2 py-0.5 font-mono text-xs">
            {name}
          </li>
        ))}
        {read.more > 0 && <li className="px-1 py-0.5 text-xs text-ink-soft">and {read.more} more</li>}
      </ul>
    </div>
  );
}

function Detail({ stage, vitals, dependencies }: { stage: RebirthStage; vitals: VitalSigns | null; dependencies: OwnDependenciesReport | null }) {
  const actor = stage.by === "seance" ? "Séance" : "the external AI";
  const tone = stage.by === "seance" ? "rb-seance" : "rb-ai";
  return (
    <div className="flex flex-col gap-4">
      <h3 className="font-typewriter text-xl font-bold">
        {stage.number}. {stage.title}
      </h3>
      <p>
        <span className={`${tone} mr-2 inline-block rounded-full border-2 px-2.5 py-0.5 font-typewriter text-xs font-bold uppercase tracking-wider`} style={{ borderColor: "var(--rb-c)", color: "var(--rb-c)" } as CSSProperties}>
          Done by: {actor}
        </span>
        {stage.summary}
      </p>
      <p className="rounded-sm border-l-4 border-line-strong bg-paper px-3 py-2 text-sm">
        {MAP_PLANNED_LABEL} {MAP_NO_RESULT}
      </p>
      {stage.id === "selected" && <RepoFacts vitals={vitals} />}
      {stage.id === "archaeology" && <DependencyList vitals={vitals} dependencies={dependencies} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <List title="Expected inputs" items={stage.inputs} />
        <List title="Expected outputs" items={stage.outputs} />
      </div>
      <List title="Rules for the AI" items={stage.rules} />
      <div>
        <p className="text-sm text-ink-soft">{MAP_KINDS_NOTE}</p>
        <div className="mt-2">
          <Chips items={stage.exampleKinds} label={`Example kinds for ${stage.title}`} />
        </div>
      </div>
      {stage.id === "condition" && <Chips items={CONDITION_LABELS} label="Condition labels the AI chooses from" />}
      {stage.id === "assets" && <Chips items={REUSE_RECOMMENDATIONS} label="Reuse recommendations the AI chooses from" />}
    </div>
  );
}

function Scene({ stage, calm, vitals, dependencies }: { stage: RebirthStage; calm: boolean; vitals: VitalSigns | null; dependencies: OwnDependenciesReport | null }) {
  switch (stage.id) {
    case "selected":
      return <SceneSelected calm={calm} vitals={vitals} />;
    case "condition":
      return <SceneCondition calm={calm} vitals={vitals} />;
    case "archaeology":
      return <SceneArchaeology calm={calm} vitals={vitals} dependencies={dependencies} />;
    case "assets":
      return <SceneAssets calm={calm} />;
    case "research":
      return <SceneResearch calm={calm} />;
    case "matching":
      return <SceneMatching calm={calm} />;
    case "scoring":
      return <ScoringScene />;
    case "blueprint":
      return <SceneBlueprint calm={calm} />;
  }
}

/** The interactive map: a ghost-guided journey through the eight stages, and a who-does-what view. */
export function WorkflowMap({ vitals = null, dependencies = null }: { vitals?: VitalSigns | null; dependencies?: OwnDependenciesReport | null }) {
  const calm = useReducedMotion();
  const base = useId();
  const panelId = `${base}-panel`;
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [view, setView] = useState<"journey" | "lanes">("journey");
  const [touring, setTouring] = useState(false);
  const [replay, setReplay] = useState(0);
  const stage = REBIRTH_STAGES[index] ?? REBIRTH_STAGES[0]!;
  // The tour is on only while it has a stage left to show. It never runs for a reader who asked for less motion.
  const tourActive = touring && index < LAST && !calm;

  useEffect(() => {
    if (!tourActive) return;
    const id = setInterval(() => {
      setDirection(1);
      setIndex((i) => Math.min(i + 1, LAST));
    }, TOUR_STEP_MS);
    return () => clearInterval(id);
  }, [tourActive]);

  function select(next: number) {
    const clamped = Math.max(0, Math.min(LAST, next));
    setDirection(clamped - index);
    setIndex(clamped);
    setTouring(false);
  }

  function toggleTour() {
    if (tourActive) {
      setTouring(false);
      return;
    }
    if (index >= LAST) {
      setDirection(-LAST);
      setIndex(0);
    }
    setTouring(true);
  }

  const dirClass = direction > 0 ? "rb-in-n" : direction < 0 ? "rb-in-p" : "";
  const toneClass = stage.by === "seance" ? "rb-seance" : "rb-ai";
  return (
    <section aria-labelledby={`${base}-heading`} className={`rb flex flex-col gap-4 ${calm ? "rb-calm" : ""}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id={`${base}-heading`} className="font-typewriter text-2xl font-bold">
          {MAP_HEADING}
        </h2>
        <div role="group" aria-label={MAP_VIEW_LABEL} className="flex overflow-hidden rounded-sm border-2 border-ink shadow-card">
          {(
            [
              ["journey", MAP_VIEW_JOURNEY],
              ["lanes", MAP_VIEW_LANES],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => {
                setTouring(false);
                setView(value);
              }}
              className="min-h-10 bg-paper-light px-3 py-1.5 font-typewriter text-xs font-bold uppercase tracking-wider aria-pressed:bg-ink aria-pressed:text-paper focus-visible:outline-3 focus-visible:outline-offset-2"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="max-w-2xl text-sm text-ink-soft">{MAP_NOTE}</p>
      <ul aria-label={MAP_KEY_LABEL} className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        <li>
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full bg-seance" />
          {MAP_KEY_SEANCE}
        </li>
        <li>
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full bg-ai" />
          {MAP_KEY_AI}
        </li>
        <li>
          <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-full bg-rust" />
          {MAP_KEY_YOU}
        </li>
      </ul>

      {view === "journey" ? (
        <>
          <GhostTrack selected={index} onSelect={select} idPrefix={base} panelId={panelId} calm={calm} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={BUTTON} onClick={() => select(index - 1)} disabled={index === 0}>
              ← {MAP_BACK}
            </button>
            {!calm && (
              <button type="button" className={`${BUTTON} border-rust-dark bg-rust text-paper-light hover:bg-rust-dark`} onClick={toggleTour} aria-pressed={tourActive}>
                {tourActive ? `❚❚ ${MAP_TOUR_PAUSE}` : `▶ ${MAP_TOUR}`}
              </button>
            )}
            <button type="button" className={BUTTON} onClick={() => select(index + 1)} disabled={index === LAST}>
              {MAP_NEXT} →
            </button>
            <button type="button" className={BUTTON} onClick={() => { setDirection(0); setReplay((n) => n + 1); }} aria-label={MAP_REPLAY_LABEL}>
              ↻ {MAP_REPLAY}
            </button>
            <span className="text-sm text-ink-soft">{mapTourNote(index + 1, REBIRTH_STAGES.length)}</span>
            {tourActive && (
              <div className="rb-tbar" aria-hidden="true" key={index}>
                <i style={{ "--dur": `${TOUR_STEP_MS}ms` } as CSSProperties} />
              </div>
            )}
          </div>
          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={`${base}-tab-${stage.id}`}
            tabIndex={0}
            className={`rounded-sm border-2 border-line-strong bg-paper-light p-3 focus-visible:outline-3 focus-visible:outline-offset-2 ${toneClass}`}
          >
            <div key={`${index}-${replay}`} className={`rb-scene ${dirClass}`}>
              {stage.id !== "scoring" && (
                <div className="rb-vf" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              )}
              <Scene stage={stage} calm={calm} vitals={vitals} dependencies={dependencies} />
            </div>
            <p className="mt-1 text-xs text-ink-soft sm:hidden">{MAP_SWIPE}</p>
            <div className="mt-3 rounded-sm border-2 border-line bg-paper p-4">
              <Detail stage={stage} vitals={vitals} dependencies={dependencies} />
            </div>
          </div>
          <p role="status" className="sr-only">
            {mapLiveText(index + 1, REBIRTH_STAGES.length, stage.title)}
          </p>
        </>
      ) : (
        <Lanes
          onGo={(i) => {
            setView("journey");
            select(i);
          }}
        />
      )}
    </section>
  );
}
