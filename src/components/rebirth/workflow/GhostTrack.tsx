"use client";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { REBIRTH_STAGES } from "@/lib/rebirth/stages";
import { GhostIcon } from "../../GhostGuide";

/**
 * The eight stages as a row of tabs, with the ghost guide floating above the selected one and saying its one line.
 * Arrow keys, Home and End move between stages. The ghost moves with the selection and decorates it: the tabs carry
 * every word a screen reader needs.
 */
export function GhostTrack({
  selected,
  onSelect,
  idPrefix,
  panelId,
  calm,
}: {
  selected: number;
  onSelect: (index: number) => void;
  idPrefix: string;
  panelId: string;
  calm: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  // Move the ghost by writing to the element, so its position can glide with a CSS transition.
  useEffect(() => {
    const tab = tabs.current[selected];
    const box = track.current;
    const g = ghost.current;
    if (!tab || !box || !g) return;
    const x = tab.offsetLeft + tab.offsetWidth / 2;
    g.style.left = `${x}px`;
    g.classList.toggle("rb-flip", x > box.scrollWidth * 0.58);
    tab.scrollIntoView?.({ inline: "center", block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [selected, calm]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = REBIRTH_STAGES.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (selected + 1) % REBIRTH_STAGES.length
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (selected - 1 + REBIRTH_STAGES.length) % REBIRTH_STAGES.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    tabs.current[next]?.focus();
  }

  const line = REBIRTH_STAGES[selected]?.ghost ?? "";
  return (
    <>
      <div ref={track} className="rb-track" role="tablist" aria-label="Workflow stages" aria-orientation="horizontal" onKeyDown={onKeyDown}>
        <div ref={ghost} className="rb-ghost" aria-hidden="true">
          <div className="rb-ghost-body">
            <GhostIcon className="w-full" />
          </div>
          <div className="rb-bubble">{line}</div>
        </div>
        {REBIRTH_STAGES.map((stage, i) => (
          <button
            key={stage.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            id={`${idPrefix}-tab-${stage.id}`}
            type="button"
            role="tab"
            aria-selected={i === selected}
            aria-controls={panelId}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => onSelect(i)}
            className={`rb-orb ${stage.by === "seance" ? "rb-seance" : "rb-ai"}`}
          >
            <b aria-hidden="true">{stage.number}</b>
            <span>{stage.short}</span>
            <small>{stage.by === "seance" ? "Séance" : "External AI"}</small>
            {/* Every stage's summary stays reachable for a screen reader, whichever stage is selected. */}
            <span className="sr-only">
              {stage.title}. {stage.summary}
            </span>
          </button>
        ))}
      </div>
      {/* On a narrow screen the speech bubble is hidden and the ghost's line sits here instead. */}
      <p className="rb-gline" aria-hidden="true">
        {line}
      </p>
    </>
  );
}
