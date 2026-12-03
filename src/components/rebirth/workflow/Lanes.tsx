import type { CSSProperties, ReactNode } from "react";
import { REBIRTH_STAGES } from "@/lib/rebirth/stages";
import { LANES_BELOW, LANES_CUT, LANES_NOTES, LANES_ROWS, MAP_SWIPE } from "@/lib/rebirthCopy";

type Tone = "you" | "seance" | "ai";
const TONE_CLASS: Record<Tone, string> = { you: "rb-you", seance: "rb-seance", ai: "rb-ai" };
const LANE_TONES: Tone[] = ["you", "seance", "ai"];
/** Rows: 1 lane names, 2 to 4 the steps before the hand-off, 5 the line, 6 to 12 the AI stages, 13 the review. */
const ROWS = 13;

function Step({ row, col, label, tone, onClick, children }: { row: number; col: number; label: string; tone: Tone; onClick?: () => void; children: ReactNode }) {
  const style = { gridRow: row, gridColumn: col, "--d": `${(0.15 + row * 0.09).toFixed(2)}s` } as CSSProperties;
  const className = `rb-step ${TONE_CLASS[tone]}`;
  const body = (
    <>
      <b>{label}</b>
      {children}
    </>
  );
  return onClick ? (
    <button type="button" className={className} style={style} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={className} style={style}>
      {body}
    </div>
  );
}

/**
 * Who does what, as a vertical swimlane: You, Séance and the external AI side by side, the steps flowing down, and a
 * line across where Séance's part ends. A stage chip opens that stage in the journey.
 */
export function Lanes({ onGo }: { onGo: (stageIndex: number) => void }) {
  const aiStages = REBIRTH_STAGES.slice(1);
  return (
    <div>
      <div className="rb-lanes">
        <div className="rb-lg" data-testid="rebirth-lanes">
          {LANES_ROWS.map((name, i) => (
            <div key={`band-${name}`} className="rb-lane" style={{ gridColumn: i + 1, gridRow: `1 / span ${ROWS}` }} aria-hidden="true" />
          ))}
          {LANES_ROWS.map((name, i) => (
            <div key={name} className={`rb-lanename ${TONE_CLASS[LANE_TONES[i]!]}`} style={{ gridColumn: i + 1, gridRow: 1 }}>
              {name}
            </div>
          ))}
          <Step row={2} col={1} label="You" tone="you">
            Choose one repository
          </Step>
          <Step row={3} col={2} label="Stage 1" tone="seance" onClick={() => onGo(0)}>
            Verify GitHub facts and build the prompt
          </Step>
          <Step row={4} col={1} label="You" tone="you">
            Copy or download the .md, then hand it to an AI agent
          </Step>
          <p className="rb-cut" style={{ gridRow: 5, gridColumn: "1 / -1" }}>
            <span className="font-typewriter font-bold text-rust-dark">▼ {LANES_CUT}</span> {LANES_BELOW}
          </p>
          {aiStages.map((stage, k) => (
            <Step key={stage.id} row={6 + k} col={3} label={`Stage ${stage.number}`} tone="ai" onClick={() => onGo(k + 1)}>
              {stage.id === "blueprint" ? "Blueprint and final report" : stage.short}
            </Step>
          ))}
          <Step row={13} col={1} label="You" tone="you">
            Review the evidence, license and risks
          </Step>
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-soft sm:hidden">{MAP_SWIPE}</p>
      <div className="rb-notes">
        {LANES_NOTES.map((note, i) => (
          <div key={note.title} style={{ "--i": i, ...(i === 3 ? { borderColor: "var(--color-rust)" } : {}) } as CSSProperties}>
            <b>{note.title}</b>
            {note.body}
          </div>
        ))}
      </div>
    </div>
  );
}
