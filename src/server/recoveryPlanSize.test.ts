import { describe, expect, it } from "vitest";
import { PLAN_SYSTEM_PROMPT } from "@/lib/recoveryPrompt";
import { parsePlanText, type RawPlan } from "@/lib/recoveryPlan";
import { PLAN_MAX_TOKENS, PLAN_TIMEOUT_MS } from "./recoveryPlanService";

// .kiro/specs/recovery-plan-sections, Requirement 1.6: the output limit fits a plan that is full to the prompt's limits.

/** The counts the prompt asks for. If the prompt changes, this test and the limit change with it. */
const PROMPT = { actions: 6, steps: 4, risks: 4, unknowns: 5, perSection: 4, perPhase: 3, reasons: 3 };
const ID = "FORK-some-owner/some-repo-name"; // a long evidence ID

const item = () => ({ text: "x".repeat(240), evidence: [ID, ID, ID, ID] });
const items = (n: number) => Array.from({ length: n }, item);

const fullPlan = (): RawPlan => ({
  summary: "s".repeat(500),
  actions: Array.from({ length: PROMPT.actions }, () => ({
    title: "t".repeat(100),
    area: "maintenance" as const,
    priority: "critical" as const,
    why: "w".repeat(300),
    steps: Array.from({ length: PROMPT.steps }, () => "s".repeat(200)),
    evidence: [ID, ID, ID, ID],
  })),
  risks: Array.from({ length: PROMPT.risks }, () => ({ risk: "r".repeat(200), evidence: [ID, ID, ID] })),
  unknowns: Array.from({ length: PROMPT.unknowns }, () => "u".repeat(200)),
  rootCauses: items(PROMPT.perSection),
  currentState: items(PROMPT.perSection).map((i) => ({ ...i, state: "broken" as const })),
  migration: items(PROMPT.perSection),
  testing: items(PROMPT.perSection),
  deployment: items(PROMPT.perSection),
  roadmap: { firstWeek: items(PROMPT.perPhase), firstMonth: items(PROMPT.perPhase), later: items(PROMPT.perPhase) },
  decision: { verdict: "fork", reasons: items(PROMPT.reasons) },
});

describe("PLAN_MAX_TOKENS", () => {
  it("fits a plan that is full to the prompt's own limits, at a pessimistic 3 characters a token", () => {
    const json = JSON.stringify(fullPlan());
    expect(parsePlanText(json).ok).toBe(true);
    expect(Math.ceil(json.length / 3)).toBeLessThanOrEqual(PLAN_MAX_TOKENS);
  });

  it("is not wildly larger than that, so a runaway reply is still cut off", () => {
    expect(PLAN_MAX_TOKENS).toBeLessThanOrEqual(12_000);
  });

  it("the prompt asks for the counts this test assumes", () => {
    expect(PLAN_SYSTEM_PROMPT).toContain('"actions": array of 3-6 objects');
    expect(PLAN_SYSTEM_PROMPT).toContain('"risks": array of 0-4 objects');
    for (const section of ["rootCauses", "currentState", "migration", "testing", "deployment"]) {
      expect(PLAN_SYSTEM_PROMPT).toMatch(new RegExp(`"${section}": array of 0-4 items`));
    }
    expect(PLAN_SYSTEM_PROMPT).toContain('"firstWeek": array of 0-3 items');
    expect(PLAN_SYSTEM_PROMPT).toContain('"reasons": array of 1-3 items');
  });

  it("the plan call waits longer than the autopsy's 30 seconds", () => {
    expect(PLAN_TIMEOUT_MS).toBe(60_000);
  });
});
