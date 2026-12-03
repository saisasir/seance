import type { CSSProperties, ReactNode } from "react";

// Small helpers for the workflow-map scenes (.kiro/specs/rebirth-prompt). Every scene is a drawing of example kinds.
// None of them has data for a finding, a score value or a progress state.

export type SceneProps = { calm: boolean };

/** Animation delay in seconds, read by the rb-* classes in rebirth.css. */
export const delay = (seconds: number): CSSProperties => ({ "--d": `${seconds}s` }) as CSSProperties;

/** Delay plus the offset a block flies in from. */
export const flyFrom = (seconds: number, dx: number, dy: number): CSSProperties =>
  ({ "--d": `${seconds}s`, "--dx": `${dx}px`, "--dy": `${dy}px` }) as CSSProperties;

/** A tombstone: a box with an arched top. */
export function tombPath(x: number, y: number, w: number, h: number, r = 14): string {
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

export function hexPoints(cx: number, cy: number, r: number): string {
  return [0, 1, 2, 3, 4, 5]
    .map((i) => `${(cx + r * Math.cos((Math.PI / 3) * i - Math.PI / 6)).toFixed(1)},${(cy + r * Math.sin((Math.PI / 3) * i - Math.PI / 6)).toFixed(1)}`)
    .join(" ");
}

/** SVG text. `cls` takes rb-b (bold), rb-m (mono), rb-ts (soft), rb-c (centred), rb-on-a (on cobalt). */
export function T({ x, y, cls = "", children }: { x: number; y: number; cls?: string; children: ReactNode }) {
  return (
    <text x={x} y={y} className={cls}>
      {children}
    </text>
  );
}

/** A dot that travels along a path, again and again. Left out when the reader wants less motion. */
export function Dot({ path, dur, begin, cls, calm }: { path: string; dur: number; begin: number; cls: string; calm: boolean }) {
  if (calm) return null;
  return (
    <circle r={4.5} className={cls} opacity={0}>
      <animateMotion dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite" path={path} />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.12;.85;1" dur={`${dur}s`} begin={`${begin}s`} repeatCount="indefinite" />
    </circle>
  );
}

/** The 640 by 340 drawing frame. The label says in words what the drawing shows, and that it is an example. */
export function Drawing({ label, defs, children }: { label: string; defs?: ReactNode; children: ReactNode }) {
  return (
    <svg viewBox="0 0 640 340" role="img" aria-label={label} className="rb-svg">
      {defs && <defs>{defs}</defs>}
      {children}
    </svg>
  );
}
