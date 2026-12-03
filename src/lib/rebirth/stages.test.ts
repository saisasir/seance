import { describe, expect, it } from "vitest";
import {
  CONDITION_LABELS,
  REBIRTH_STAGES,
  REBIRTH_STAGE_IDS,
  REUSE_RECOMMENDATIONS,
  SCORE_DIMENSIONS,
  stageById,
} from "./stages";

describe("rebirth stages", () => {
  it("has the eight stages, in order, with the agreed titles", () => {
    expect(REBIRTH_STAGES.map((s) => s.title)).toEqual([
      "Repository Selected",
      "Repository Condition Assessment",
      "Repository Archaeology",
      "Reusable Asset Extraction",
      "Modern Problem Research",
      "Opportunity Matching",
      "Scoring and Feasibility",
      "Product Blueprint",
    ]);
    expect(REBIRTH_STAGES.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(REBIRTH_STAGES.map((s) => s.id)).toEqual([...REBIRTH_STAGE_IDS]);
  });

  it("gives every stage text, inputs, outputs and rules", () => {
    for (const s of REBIRTH_STAGES) {
      expect(s.summary.length, s.id).toBeGreaterThan(20);
      expect(s.inputs.length, s.id).toBeGreaterThan(0);
      expect(s.outputs.length, s.id).toBeGreaterThan(0);
      expect(s.rules.length, s.id).toBeGreaterThan(0);
      expect(s.exampleKinds.length, s.id).toBeGreaterThan(0);
    }
  });

  it("keeps each ghost line to 15 words or fewer", () => {
    for (const s of REBIRTH_STAGES) {
      expect(s.ghost.split(/\s+/).length, s.id).toBeLessThanOrEqual(15);
    }
  });

  it("P7: a stage has no field that can hold a finding, a score value or a progress state", () => {
    const allowed = ["by", "exampleKinds", "ghost", "id", "inputs", "number", "outputs", "rules", "short", "summary", "title"];
    for (const s of REBIRTH_STAGES) expect(Object.keys(s).sort(), s.id).toEqual(allowed);
  });

  it("names who does each stage: Séance for stage 1 only, the external AI for the rest", () => {
    expect(REBIRTH_STAGES.map((s) => s.by)).toEqual(["seance", "ai", "ai", "ai", "ai", "ai", "ai", "ai"]);
  });

  it("gives every stage its own one-word track label", () => {
    const labels = REBIRTH_STAGES.map((s) => s.short);
    expect(new Set(labels).size).toBe(8);
    for (const l of labels) expect(l).toMatch(/^[A-Za-z]+$/);
  });

  it("looks a stage up by id", () => {
    expect(stageById("scoring").title).toBe("Scoring and Feasibility");
  });

  it("lists the five condition labels and five reuse recommendations", () => {
    expect([...CONDITION_LABELS]).toEqual(["Abandoned", "Inactive", "Finished / Stable", "Underutilized", "Unknown"]);
    expect(REUSE_RECOMMENDATIONS).toHaveLength(5);
  });
});

describe("P5: score dimensions", () => {
  it("has six dimensions whose weights add up to 100", () => {
    expect(SCORE_DIMENSIONS).toHaveLength(6);
    expect(SCORE_DIMENSIONS.reduce((sum, d) => sum + d.weight, 0)).toBe(100);
  });

  it("uses the agreed weights", () => {
    expect(SCORE_DIMENSIONS.map((d) => [d.label, d.weight])).toEqual([
      ["Technical reusability", 25],
      ["Modern problem relevance", 20],
      ["Implementation feasibility", 20],
      ["Original engineering value", 15],
      ["Maintenance and compatibility", 10],
      ["License and security suitability", 10],
    ]);
  });

  it("has no dimension about popularity", () => {
    for (const d of SCORE_DIMENSIONS) {
      expect(`${d.id} ${d.label} ${d.asks}`.toLowerCase()).not.toMatch(/popular|stars|forks/);
    }
  });
});
