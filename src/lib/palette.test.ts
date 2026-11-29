import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the real palette from the stylesheet, so the check can't drift from what ships.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

function color(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (!match?.[1]) throw new Error(`--color-${name} not found in globals.css`);
  return match[1];
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

/** WCAG 2.x contrast ratio. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const BACKGROUNDS = ["crypt-950", "crypt-900", "crypt-800"] as const;
const TEXT_COLORS = ["bone", "bone-dim", "glow"] as const;

describe("palette contrast (WCAG)", () => {
  it("computes known ratios correctly", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  it.each(TEXT_COLORS.flatMap((fg) => BACKGROUNDS.map((bg) => [fg, bg] as const)))(
    "text %s on %s is at least 4.5:1",
    (fg, bg) => {
      expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("button text (crypt-950) on the glow accent is at least 4.5:1", () => {
    expect(contrast(color("crypt-950"), color("glow"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(BACKGROUNDS)("the glow focus ring on %s is at least 3:1", (bg) => {
    expect(contrast(color("glow"), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it.each(["crypt-950", "crypt-900"] as const)("the input and button borders (bone-dim) on %s are at least 3:1", (bg) => {
    expect(contrast(color("bone-dim"), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it("uses exactly one accent color: green", () => {
    const accent = color("glow");
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16)) as [number, number, number];
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    const names = [...css.matchAll(/--color-([a-z0-9-]+):/g)].map((m) => m[1]);
    expect(names.sort()).toEqual(["bone", "bone-dim", "crypt-700", "crypt-800", "crypt-900", "crypt-950", "glow"]);
  });
});
