"use client";

import { IconBadge } from "./Icon";
import { useMemo, useState } from "react";
import { SCORE_PART_LABELS, SIMULATOR_COPY } from "@/lib/copy";
import type { VitalSigns } from "@/lib/schemas";
import { baselineMatches, scenariosFor, simulate, type ScenarioId } from "@/lib/simulator";

const BUTTON =
  "rounded-sm border-2 border-ink bg-paper px-3 py-1 text-sm font-bold text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2";

/**
 * Tick fixes and see what the score rules would give. It runs in the browser on the vital signs already on the page,
 * and it changes nothing on the page. It says that it is hypothetical, and that test coverage is not measured.
 */
export function Simulator({ vitals }: { vitals: VitalSigns }) {
  const matches = useMemo(() => baselineMatches(vitals), [vitals]);
  const scenarios = useMemo(() => scenariosFor(vitals), [vitals]);
  const [ticked, setTicked] = useState<ScenarioId[]>([]);
  const result = useMemo(() => simulate(vitals, ticked), [vitals, ticked]);

  if (!matches) {
    return (
      <p className="rounded-[1.25rem] border-[length:var(--frame-width)] border-line-strong bg-paper-light shadow-card p-4 text-sm text-ink-soft" data-testid="simulator-off">
        {SIMULATOR_COPY.off}
      </p>
    );
  }
  const toggle = (id: ScenarioId) => setTicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const changed = result.parts.filter((p) => p.after !== p.before);
  return (
    <div className="min-w-0 space-y-4 rounded-[1.25rem] border-[length:var(--frame-width)] border-line-strong bg-paper-light shadow-card p-4 sm:p-5" data-testid="simulator">
      <div className="flex items-center gap-3 border-b-[3px] border-dashed border-line pb-2.5 dark:border-b dark:border-dotted dark:border-line-strong"><IconBadge name="flask" /><h3 className="font-typewriter text-xl font-bold">{SIMULATOR_COPY.title}</h3></div>
      <p>{SIMULATOR_COPY.intro}</p>
      <p className="text-sm text-ink-soft" data-testid="simulator-hypothetical">
        {SIMULATOR_COPY.hypothetical}
      </p>
      <fieldset>
        <legend className="font-bold">{SIMULATOR_COPY.groupLabel}</legend>
        <ul className="mt-2 space-y-2">
          {scenarios.map((s) => {
            const inputId = `sim-${s.id}`;
            const note = !s.available || !s.measured ? s.reason : null;
            return (
              <li key={s.id} data-scenario={s.id}>
                <label htmlFor={inputId} className="flex items-start gap-2">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="mt-1 h-4 w-4"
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
        <button type="button" className={`${BUTTON} mt-3`} onClick={() => setTicked([])} disabled={ticked.length === 0}>
          {SIMULATOR_COPY.reset}
        </button>
      </fieldset>
      <div aria-live="polite" data-testid="simulator-result" className="space-y-2">
        <p className="font-typewriter text-xl font-bold">
          {SIMULATOR_COPY.real}: {result.baseline.score}. {SIMULATOR_COPY.simulated}: {result.simulated.score} ({result.simulated.label}).
        </p>
        <p>{result.delta === 0 ? SIMULATOR_COPY.noChange : SIMULATOR_COPY.gain(result.delta)}</p>
        {result.ignored.length > 0 && (
          <p className="text-sm text-ink-soft" data-testid="simulator-ignored">
            Left out: {result.ignored.map((x) => x.reason).join(" ")}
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
  );
}
