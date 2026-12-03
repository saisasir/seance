import { describe, expect, it } from "vitest";
import { ERROR_COPY, GHOST_LINES, ghostLine, LOADING_MESSAGES, SECTION_IDS, STATUS_COPY } from "./copy";
import { ERROR_CODES, messageFor } from "./errors";
import { STATUSES } from "./status";

const words = (s: string) => s.trim().split(/\s+/);

describe("ghost guide lines", () => {
  // Was 11, then 12 after signal-depth added "signals", 13 with community-fixes, 14 with recovery-architect ("plan"), and 15 with ecosystem-record ("ecosystem"). Now 16: code-study added "code".
  it("has exactly one line for each of the 16 sections", () => {
    expect(SECTION_IDS).toHaveLength(16);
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

  it.each(STATUSES.flatMap((status) => SECTION_IDS.map((id) => [status, id, ghostLine(id, status)] as const)))(
    "%s/%s: still one short sentence",
    (_status, _id, line) => {
      expect(words(line).length).toBeLessThanOrEqual(15);
      expect(line).toMatch(/^[^.!?]+[.!?]$/);
    },
  );
});

describe("status copy", () => {
  it("uses the required wording for complete projects", () => {
    expect(STATUS_COPY.complete.causeTitle).toBe("Why it is quiet");
    expect(STATUS_COPY.complete.badge).toBe("Status: Complete");
    expect(STATUS_COPY.dead.badge).toBe("Status: Dead");
    expect(STATUS_COPY.alive.badge).toBe("Status: Alive");
  });

  it("keeps the DAILY_LIMIT wording from the brief", () => {
    expect(ERROR_COPY.DAILY_LIMIT.headline).toBe("The coroner has gone home for the night.");
    expect(messageFor("DAILY_LIMIT")).toBe("The coroner has gone home for the night. Come back tomorrow.");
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
