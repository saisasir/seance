"use client";
import { useState, type CSSProperties } from "react";
import { SCORE_DIMENSIONS } from "@/lib/rebirth/stages";
import { MAP_SCORE_NOTE } from "@/lib/rebirthCopy";

/**
 * Stage 7: the six weights as clickable segments. They are weights from the scoring plan, never scores. Séance shows no
 * score for any repository here. Confidence, unknowns and blockers sit apart from the score on purpose.
 */
export function ScoringScene() {
  const [open, setOpen] = useState(0);
  const dim = SCORE_DIMENSIONS[open] ?? SCORE_DIMENSIONS[0]!;
  const style = (w: number, i: number) => ({ "--w": w, "--i": i }) as CSSProperties;
  return (
    <div className="rb-scene">
      <div className="min-w-[520px]">
        <h3 className="font-typewriter text-xs font-bold uppercase tracking-widest text-ink-soft">Six dimensions. These are weights, not scores.</h3>
        <p className="mt-1 text-sm text-ink-soft">{MAP_SCORE_NOTE}</p>
        <div role="group" aria-label="Score dimension weights" className="rb-wbar">
          {SCORE_DIMENSIONS.map((d, i) => (
            <button key={d.id} type="button" style={style(d.weight, i)} aria-pressed={i === open} aria-label={`${d.label}, weight ${d.weight} percent`} onClick={() => setOpen(i)}>
              {d.weight}%
            </button>
          ))}
        </div>
        <div className="rb-wlab" aria-hidden="true">
          {SCORE_DIMENSIONS.map((d) => (
            <span key={d.id} style={{ "--w": d.weight } as CSSProperties}>
              {d.label.split(" ")[0]}
            </span>
          ))}
        </div>
        <p key={dim.id} className="rb-ask" aria-live="polite">
          <b className="font-typewriter">{dim.label}</b> (weight {dim.weight}%)
          <br />
          {dim.asks}
        </p>
        <div className="rb-sep">
          <div style={{ "--i": 0 } as CSSProperties}>
            <b>Confidence</b>Reported separately from the score.
          </div>
          <div style={{ "--i": 1 } as CSSProperties}>
            <b>Unknowns</b>Listed. Never counted as good news.
          </div>
          <div className="rb-block" style={{ "--i": 2 } as CSSProperties}>
            <b>Blockers</b>License or security blockers can rule out direct reuse.
          </div>
        </div>
        <p className="rb-nopop">
          <s>Historical popularity</s> is not a dimension and adds nothing to the score.
        </p>
      </div>
    </div>
  );
}
