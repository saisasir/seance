import { describe, expect, it } from "vitest";
import { validAutopsy } from "../../test/fixtures";
import { autopsySchema, parseAutopsyText, stripCodeFences } from "./autopsy";

const valid = validAutopsy();
const json = JSON.stringify(valid);

describe("stripCodeFences", () => {
  it.each([
    [json, json],
    ["```json\n" + json + "\n```", json],
    ["```\n" + json + "\n```", json],
    ["  ```JSON\r\n" + json + "\r\n```  ", json],
    ["```json " + json + "```", json],
  ])("strips %#", (input, expected) => {
    expect(stripCodeFences(input)).toBe(expected);
  });

  it("leaves text without a surrounding fence alone", () => {
    expect(stripCodeFences("Here you go: ```json {}```")).toBe("Here you go: ```json {}```");
  });
});

describe("parseAutopsyText", () => {
  it("accepts valid JSON, with or without fences", () => {
    expect(parseAutopsyText(json)).toEqual({ ok: true, value: valid });
    expect(parseAutopsyText("```json\n" + json + "\n```")).toEqual({ ok: true, value: valid });
  });

  it("drops unknown fields", () => {
    const parsed = parseAutopsyText(JSON.stringify({ ...valid, extra: "x" }));
    expect(parsed.ok && "extra" in parsed.value).toBe(false);
  });

  it("explains invalid JSON", () => {
    const parsed = parseAutopsyText("{ not json");
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.error).toMatch(/^The reply was not valid JSON/);
  });

  it("explains empty replies", () => {
    expect(parseAutopsyText("   ")).toEqual({ ok: false, error: "The reply was empty. Return the JSON object." });
  });

  it("lists each schema problem with its path", () => {
    const parsed = parseAutopsyText(JSON.stringify({ ...valid, confidence: "certain", whatBrokeIt: [] }));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toContain("- confidence:");
      expect(parsed.error).toContain("- whatBrokeIt:");
    }
  });
});

describe("autopsySchema bounds", () => {
  const ok = (a: unknown) => autopsySchema.safeParse(a).success;

  it("accepts real dates and unknown, rejects others", () => {
    expect(ok({ ...valid, timeOfDeath: { date: "unknown", reason: "No commits." } })).toBe(true);
    expect(ok({ ...valid, timeOfDeath: { date: "2024-02-29", reason: "r" } })).toBe(true);
    for (const date of ["2023-02-29", "2024-13-01", "2024-1-1", "last spring", "", "2024-06-01T00:00:00Z"]) {
      expect(ok({ ...valid, timeOfDeath: { date, reason: "r" } })).toBe(false);
    }
  });

  it("enforces array sizes", () => {
    expect(ok({ ...valid, whatBrokeIt: [] })).toBe(false);
    expect(ok({ ...valid, whatBrokeIt: ["Nothing is broken."] })).toBe(true);
    expect(ok({ ...valid, whatBrokeIt: Array(6).fill("a") })).toBe(false);
    expect(ok({ ...valid, resurrectionSteps: ["Fix a", "Fix b"] })).toBe(false);
    expect(ok({ ...valid, resurrectionSteps: Array(7).fill("Fix it") })).toBe(false);
    expect(ok({ ...valid, modernAlternatives: Array(4).fill({ name: "x", oneLiner: "y" }) })).toBe(false);
    expect(ok({ ...valid, evidence: [] })).toBe(false);
  });

  it("rejects blank strings and steps that don't start with a letter", () => {
    expect(ok({ ...valid, causeOfDeath: "   " })).toBe(false);
    expect(ok({ ...valid, resurrectionSteps: ["1. Update deps", "Fix b", "Fix c"] })).toBe(false);
    expect(ok({ ...valid, resurrectionSteps: ["- Update deps", "Fix b", "Fix c"] })).toBe(false);
  });

  it("enforces string lengths", () => {
    expect(ok({ ...valid, causeOfDeath: "x".repeat(601) })).toBe(false);
    expect(ok({ ...valid, whatBrokeIt: ["x".repeat(161), "b"] })).toBe(false);
  });
});
