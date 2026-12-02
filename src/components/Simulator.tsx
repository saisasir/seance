"use client";

import { IconBadge } from "./Icon";
import { MoreFrame, useCardMore } from "./Section";
import { useMemo, useState } from "react";
import { SCORE_PART_LABELS, SIMULATOR_COPY } from "@/lib/copy";
import { SIMULATOR_EXTRA_COPY as RISKS } from "@/lib/historyCopy";
import type { VitalSigns } from "@/lib/schemas";
import { baselineMatches, scenariosFor, type ScenarioId } from "@/lib/simulator";
import {
  extraScenariosFor,
  remainingRisks,
  simulateWithExtras,
  type CommunityInput,
  type EcosystemInput,
  type ExtraScenario,
  type ExtraScenarioId,
  type SimulatorExtras,
} from "@/lib/simulatorExtras";

const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-3 py-1 text-sm font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

/**
 * Tick fixes and see what the score rules would give. It runs in the browser on the vital signs already on the page,
 * and it changes nothing on the page. It says that it is hypothetical, and that test coverage is not measured.
 * `ecosystem` and `community` are the loaded report parts (.kiro/specs/simulator-scenarios): "unavailable" when they
 * failed to load, and left out while they load. Without them the simulator shows the seven score fixes only.
 */
export function Simulator({
  vitals,
  ecosystem,
  community,
  className = "",
  wideClassName = "",
}: {
  vitals: VitalSigns;
  ecosystem?: EcosystemInput | "unavailable";
  community?: CommunityInput | "unavailable";
  className?: string;
  wideClassName?: string;
}) {
  const matches = useMemo(() => baselineMatches(vitals), [vitals]);
  const extras = useMemo<SimulatorExtras>(() => ({ ...(ecosystem !== undefined && { ecosystem }), ...(community !== undefined && { community }) }), [ecosystem, community]);
  const extraList = useMemo(() => extraScenariosFor(vitals, extras), [vitals, extras]);
  const scenarios = useMemo<Row[]>(
    () => [
      ...scenariosFor(vitals),
      ...extraList.filter((s) => s.kind === "score").map((s) => ({ id: s.id, title: s.title, assumption: s.assumption, available: s.available, reason: s.reason, measured: true })),
    ],
    [vitals, extraList],
  );
  const riskFixes = useMemo(() => extraList.filter((s) => s.kind === "risk-only"), [extraList]);
  const [ticked, setTicked] = useState<Tick[]>([]);
  const result = useMemo(() => simulateWithExtras(vitals, ticked, extras), [vitals, ticked, extras]);
  const risks = useMemo(() => remainingRisks(vitals, ticked, extras), [vitals, ticked, extras]);

  if (!matches) {
    return (
      <p className="rounded-[1.25rem] border-[length:var(--frame-width)] border-ink dark:border-line-strong bg-paper-light shadow-card p-4 text-sm text-ink-soft" data-testid="simulator-off">
        {SIMULATOR_COPY.off}
      </p>
    );
  }
  const toggle = (id: Tick) => setTicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const changed = result.parts.filter((p) => p.after !== p.before);
  return (
    <MoreFrame testId="simulator" className={className} wideClassName={wideClassName}>
      <SimulatorBody scenarios={scenarios} riskFixes={riskFixes} risks={risks} ticked={ticked} toggle={toggle} result={result} changed={changed} reset={() => setTicked([])} />
    </MoreFrame>
  );
}
type Tick = ScenarioId | ExtraScenarioId;
/** One checkbox in the score list: the seven old fixes, then the fork. */
type Row = { id: Tick; title: string; assumption: string; available: boolean; reason: string | null; measured: boolean };
type SimulatorBodyProps = {
  scenarios: Row[];
  riskFixes: ExtraScenario[];
  risks: ReturnType<typeof remainingRisks>;
  ticked: Tick[];
  toggle: (id: Tick) => void;
  result: ReturnType<typeof simulateWithExtras>;
  changed: ReturnType<typeof simulateWithExtras>["parts"];
  reset: () => void;
};
/** Five fixes first. "Show more" opens the rest. The result sits in its own box beside the list. */
function SimulatorBody({ scenarios, riskFixes, risks, ticked, toggle, result, changed, reset }: SimulatorBodyProps) {
  const FIRST = 5;
  const wide = useCardMore(scenarios.length > FIRST ? scenarios.length - FIRST : null);
  return (
    <>
      <div className="flex items-center gap-3 border-b-[3px] border-dashed border-line pb-2.5 dark:border-b dark:border-dotted dark:border-line-strong"><IconBadge name="flask" /><h3 className="font-typewriter text-xl font-bold">{SIMULATOR_COPY.title}</h3></div>
      <p>{SIMULATOR_COPY.intro}</p>
      <p className="text-sm text-ink-soft" data-testid="simulator-hypothetical">
        {SIMULATOR_COPY.hypothetical}
      </p>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_17rem]">
      <fieldset>
        <legend className="font-bold">{SIMULATOR_COPY.groupLabel}</legend>
        <ul className="mt-2 space-y-2">
          {(wide ? scenarios : scenarios.slice(0, FIRST)).map((s) => {
            const inputId = `sim-${s.id}`;
            const note = !s.available || !s.measured ? s.reason : null;
            return (
              <li key={s.id} data-scenario={s.id}>
                <label htmlFor={inputId} className="flex items-start gap-2">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="mt-0.5 h-5 w-5 shrink-0 accent-rust"
                    checked={ticked.includes(s.id)}
                    disabled={!s.available}
                    onChange={() => toggle(s.id)}
                  />
                  <span>
                    {s.title}
                    {s.available && s.measured && <span className="block text-sm text-ink-soft">{s.assumption}</span>}
                    {note && (
                      <span className="block text-sm text-ink-soft" data-testid={`note-${s.id}`}>
                        {s.available ? "" : `${SIMULATOR_COPY.unavailable}: `}
                        {note}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <button type="button" className={`${BUTTON} mt-3`} onClick={reset} disabled={ticked.length === 0}>
          {SIMULATOR_COPY.reset}
        </button>
      </fieldset>
      <div
        aria-live="polite"
        data-testid="simulator-result"
        className="space-y-2 rounded-2xl border-2 border-ink bg-[#d7f0dc] p-4 shadow-[3px_3px_0_var(--ink-shadow)] dark:border dark:border-line-strong dark:bg-paper dark:shadow-none"
      >
        {/* The sentence for a screen reader. The same numbers, drawn larger, follow it. */}
        <p className="sr-only">
          {SIMULATOR_COPY.real}: {result.baseline.score}. {SIMULATOR_COPY.simulated}: {result.simulated.score} ({result.simulated.label}).
        </p>
        <p aria-hidden="true" className="text-sm">
          {SIMULATOR_COPY.real} &rarr; {SIMULATOR_COPY.simulated.charAt(0).toLowerCase()}
          {SIMULATOR_COPY.simulated.slice(1)}
        </p>
        <p aria-hidden="true" className="font-typewriter text-4xl font-bold">
          {result.baseline.score} <span className="px-1">&rarr;</span> {result.simulated.score}
        </p>
        <p>
          {result.delta === 0 ? (
            SIMULATOR_COPY.noChange
          ) : (
            <>
              <span className="sr-only">{SIMULATOR_COPY.gain(result.delta)} </span>
              <span aria-hidden="true">
                +{result.delta} point{result.delta === 1 ? "" : "s"} &middot; {result.simulated.label}
              </span>
            </>
          )}
        </p>
        {result.ignored.length + result.extraIgnored.length > 0 && (
          <p className="text-sm text-ink-soft" data-testid="simulator-ignored">
            <span className="sr-only">Left out: </span>
            {[...result.ignored, ...result.extraIgnored].map((x) => x.reason).join(" ")}
          </p>
        )}
        {changed.length > 0 && (
          <ul className="list-disc pl-6 text-sm" data-testid="simulator-parts">
            {changed.map((p) => (
              <li key={p.key} data-part={p.key}>
                {SCORE_PART_LABELS[p.key]}: {p.before} to {p.after} of {p.max}
              </li>
            ))}
          </ul>
        )}
      </div>
      </div>
      <RisksPanel riskFixes={riskFixes} risks={risks} ticked={ticked} toggle={toggle} />
    </>
  );
}
/**
 * What is still true after the ticked fixes, built by code from the same data. The two fixes that have no score input
 * (update the dependencies, replace what is deprecated) live here, because they only remove lines from this list.
 */
function RisksPanel({ riskFixes, risks, ticked, toggle }: { riskFixes: ExtraScenario[]; risks: ReturnType<typeof remainingRisks>; ticked: Tick[]; toggle: (id: Tick) => void }) {
  return (
    <section aria-labelledby="sim-risks-heading" data-testid="simulator-risks" className="space-y-3 border-t-2 border-dashed border-line pt-4">
      <h4 id="sim-risks-heading" className="font-typewriter text-lg font-bold">
        {RISKS.risksHeading}
      </h4>
      <p className="text-sm text-ink-soft" data-testid="simulator-risks-hypothetical">
        {RISKS.risksIntro}
      </p>
      {riskFixes.length > 0 && (
        <fieldset data-testid="simulator-risk-fixes">
          <legend className="font-bold">{RISKS.riskFixesLabel}</legend>
          <p className="text-sm text-ink-soft">{RISKS.riskFixesNote}</p>
          <ul className="mt-2 space-y-2">
            {riskFixes.map((s) => (
              <li key={s.id} data-scenario={s.id}>
                <label htmlFor={`sim-${s.id}`} className="flex items-start gap-2">
                  <input id={`sim-${s.id}`} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-rust" checked={ticked.includes(s.id)} disabled={!s.available} onChange={() => toggle(s.id)} />
                  <span>
                    {s.title}
                    <span className="block text-sm text-ink-soft" data-testid={`note-${s.id}`}>
                      {s.available ? s.assumption : `${SIMULATOR_COPY.unavailable}: ${s.reason ?? ""}`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <ul aria-label={RISKS.listLabel} className="list-disc space-y-2 pl-6" data-testid="simulator-risk-list">
        {risks.remaining.map((r) => (
          <li key={r.id} data-risk={r.id} data-kind={r.kind} className="break-words">
            <span className="font-bold">{r.kind === "unknown" ? RISKS.unknown : RISKS.stillTrue}:</span> {r.text}
            <span className="block text-sm text-ink-soft">
              {RISKS.next}: {r.next}
            </span>
          </li>
        ))}
      </ul>
      {risks.cleared.length > 0 && (
        <div data-testid="simulator-risks-cleared">
          <h5 className="font-bold">{RISKS.clearedHeading}</h5>
          <ul className="list-disc space-y-1 pl-6 text-sm">
            {risks.cleared.map((t) => (
              <li key={t} className="break-words">
                {t}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

