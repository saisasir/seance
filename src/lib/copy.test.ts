import { describe, expect, it } from "vitest";
import { ERROR_COPY, GHOST_LINES, LOADING_MESSAGES, SECTION_IDS } from "./copy";
import { ERROR_CODES } from "./errors";

const words = (s: string) => s.trim().split(/\s+/);

describe("ghost guide lines", () => {
  it("has exactly one line for each of the 11 sections", () => {
    expect(SECTION_IDS).toHaveLength(11);
    expect(Object.keys(GHOST_LINES).sort()).toEqual([...SECTION_IDS].sort());
  });

  it.each(SECTION_IDS.map((id) => [id, GHOST_LINES[id]] as const))("%s: one short sentence, at most 15 words", (_id, line) => {
    expect(words(line).length).toBeLessThanOrEqual(15);
    // One sentence: ends with a single terminal mark, and has none in the middle.
    expect(line).toMatch(/^[^.!?]+[.!?]$/);
    expect(line).toMatch(/^[A-Z]/);
  });

  it("has no repeated lines", () => {
    expect(new Set(Object.values(GHOST_LINES)).size).toBe(SECTION_IDS.length);
  });
});

describe("loading messages", () => {
  it("are all short and end with an ellipsis", () => {
    for (const m of LOADING_MESSAGES) {
      expect(m.endsWith("...")).toBe(true);
      expect(words(m).length).toBeLessThanOrEqual(8);
    }
  });
});

describe("error copy", () => {
  it("has an entry for every API error code and OFFLINE, and nothing else", () => {
    expect(Object.keys(ERROR_COPY).sort()).toEqual([...ERROR_CODES, "OFFLINE"].sort());
  });

  it.each(Object.entries(ERROR_COPY))("%s: says what happened and what to do next, in full sentences", (_code, copy) => {
    expect(copy.happened).toMatch(/[.!?]$/);
    expect(copy.nextStep).toMatch(/[.!?]$/);
    expect(copy.headline).toMatch(/[.!?]$/);
    expect(copy.happened).not.toBe(copy.nextStep);
  });

  it("does not blame the user for server-side failures", () => {
    for (const code of ["AI_FAILED", "NETWORK_ERROR", "UPSTREAM_ERROR", "INTERNAL_ERROR"] as const) {
      expect(ERROR_COPY[code].happened).not.toMatch(/\byou\b/i);
    }
  });
});
