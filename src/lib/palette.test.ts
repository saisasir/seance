import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the real palette from the stylesheet, so the check can't drift from what ships.
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

const DARK_SELECTOR = 'html[data-theme="dark"] {';
const darkStart = css.indexOf(DARK_SELECTOR);
if (darkStart < 0) throw new Error("The dark theme block was not found in globals.css");
/** The light theme lives in @theme, before the dark block. The dark block ends at its first closing brace. */
const LIGHT_CSS = css.slice(0, darkStart);
const DARK_CSS = css.slice(darkStart, css.indexOf("}", darkStart));

type Mode = "light" | "dark";
const MODES: readonly Mode[] = ["light", "dark"];

function tokenNames(source: string): string[] {
  return [...source.matchAll(/--color-([a-z0-9-]+):/g)].map((m) => m[1] as string).sort();
}

/** A color for a mode. The dark block overrides names from the light block; any name it skips keeps its light value. */
function color(name: string, mode: Mode = "light"): string {
  const sources = mode === "dark" ? [DARK_CSS, LIGHT_CSS] : [LIGHT_CSS];
  for (const source of sources) {
    const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(source);
    if (match?.[1]) return match[1];
  }
  throw new Error(`--color-${name} not found for the ${mode} theme in globals.css`);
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
const SURFACES = ["paper", "paper-light", "paper-deep"] as const;
const READING_SURFACES = [...SURFACES, "tab", "marker"] as const;
const CORE_TOKENS = [
  "ai",
  "ink",
  "ink-soft",
  "line",
  "line-strong",
  "marker",
  "on-ai",
  "on-seance",
  "paper",
  "paper-deep",
  "paper-light",
  "rust",
  "rust-dark",
  "seance",
  "tab",
  "tab-ink",
] as const;
const DECORATION_TOKENS = ["moon", "pumpkin", "pumpkin-deep", "stem", "violet"] as const;

describe("palette contrast (WCAG)", () => {
  it("computes known ratios correctly", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  describe.each(MODES)("%s theme", (mode) => {
    const c = (name: string) => color(name, mode);

    it.each(["ink", "ink-soft"].flatMap((fg) => READING_SURFACES.filter((bg) => !(fg === "ink-soft" && bg === "marker" && mode === "light")).map((bg) => [fg, bg] as const)))(
      "text %s on %s is at least 4.5:1",
      (fg, bg) => {
        expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.each(SURFACES)("small accent text (rust-dark) on %s is at least 4.5:1", (bg) => {
      expect(contrast(c("rust-dark"), c(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(["rust", "rust-dark"] as const)("button text (paper-light) on %s is at least 4.5:1", (bg) => {
      expect(contrast(c("paper-light"), c(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it("tab text (tab-ink) on the document tab is at least 4.5:1", () => {
      expect(contrast(c("tab-ink"), c("tab"))).toBeGreaterThanOrEqual(4.5);
    });

    // Rebirth workflow map: teal marks Séance and cobalt (violet at night) marks the external AI. Both are used as text,
    // as a ring around a stage, and as a fill behind white or dark text.
    it.each(["seance", "ai"] as const)("the %s colour as text on every surface is at least 4.5:1", (fg) => {
      for (const bg of SURFACES) expect(contrast(c(fg), c(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
    it.each([
      ["on-seance", "seance"],
      ["on-ai", "ai"],
    ] as const)("text %s on a %s fill is at least 4.5:1", (fg, bg) => {
      expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
    });
    it.each(["paper", "paper-light"] as const)("the input and card borders (line-strong) on %s are at least 3:1", (bg) => {
      expect(contrast(c("line-strong"), c(bg))).toBeGreaterThanOrEqual(3);
    });

    it.each([...SURFACES, "marker"] as const)("the ink focus ring on %s is at least 3:1", (bg) => {
      expect(contrast(c("ink"), c(bg))).toBeGreaterThanOrEqual(3);
    });
  });

  it.each(MODES)("the tombstone stone (ink) and its carving (paper-light) are at least 4.5:1 apart in %s mode", (mode) => {
    // Tombstone.tsx draws fill-ink for the stone and fill-paper-light for the carving, on the paper-light card.
    expect(contrast(color("ink", mode), color("paper-light", mode))).toBeGreaterThanOrEqual(4.5);
  });

  it("lists exactly the light tokens plus the decoration tokens", () => {
    expect(tokenNames(LIGHT_CSS)).toEqual([...CORE_TOKENS, ...DECORATION_TOKENS].sort());
  });

  it("makes the dark theme replace only core tokens, so the decorations never change between modes", () => {
    const replaced = tokenNames(DARK_CSS);
    for (const name of replaced) expect(CORE_TOKENS as readonly string[]).toContain(name);
    expect(replaced).toEqual([...CORE_TOKENS].sort());
  });

  it("keeps rust a warm red in light mode and a pumpkin orange in dark mode, never green or purple", () => {
    const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    for (const mode of MODES) {
      const [r, g, b] = channels(color("rust", mode));
      expect(r).toBeGreaterThan(g);
      expect(r).toBeGreaterThan(b);
    }
    const [, g, b] = channels(color("rust", "dark"));
    expect(g).toBeGreaterThan(b);
  });

  it("makes dark mode dark and light mode light", () => {
    expect(luminance(color("paper", "dark"))).toBeLessThan(0.02);
    expect(luminance(color("paper", "light"))).toBeGreaterThan(0.6);
    expect(luminance(color("ink", "dark"))).toBeGreaterThan(0.5);
    expect(luminance(color("ink", "light"))).toBeLessThan(0.02);
  });

  it("gives the dark theme a violet cast: the blue channel beats the green one on every dark surface", () => {
    for (const name of SURFACES) {
      const hex = color(name, "dark");
      expect(parseInt(hex.slice(5, 7), 16)).toBeGreaterThan(parseInt(hex.slice(3, 5), 16));
    }
  });

  it.each(["pumpkin", "moon", "violet"] as const)("the %s decoration stands out from the dark paper at 3:1 or better", (name) => {
    expect(contrast(color(name, "dark"), color("paper", "dark"))).toBeGreaterThanOrEqual(3);
  });
});