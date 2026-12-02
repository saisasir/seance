import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { communityWith, fullRawPlan, makeCatalogue, reportFrom } from "../../test/planFixtures";
import { PLAN_COPY } from "@/lib/copy";
import { ok } from "@/lib/result";
import type { PlanReport } from "@/lib/recoveryPlan";
import { RecoveryPlan } from "./RecoveryPlan";

// .kiro/specs/recovery-plan-sections, Requirement 7: ten sections, the first three and the priority actions open,
// the rest behind real buttons, an empty section that says so, and the decision with the code's recommendation.
const ORDER = ["summary", "rootCauses", "currentState", "actions", "migration", "testing", "deployment", "roadmap", "risks", "decision"] as const;

async function open(report: PlanReport) {
  const user = userEvent.setup();
  const view = render(<RecoveryPlan load={vi.fn(async () => ok(report))} />);
  await user.click(screen.getByRole("button", { name: PLAN_COPY.button }));
  await screen.findByTestId("recovery-plan");
  return { user, ...view };
}
const section = (id: (typeof ORDER)[number]) => screen.getByTestId(`plan-section-${id}`);

describe("RecoveryPlan: the ten sections", () => {
  it("shows ten sections in the fixed order, each with a numbered plain heading", async () => {
    await open(reportFrom(makeCatalogue(), fullRawPlan()));
    const ids = screen.getAllByTestId(/^plan-section-/).map((el) => el.getAttribute("data-testid"));
    expect(ids).toEqual(ORDER.map((id) => `plan-section-${id}`));
    ORDER.forEach((id, i) => {
      expect(within(section(id)).getByRole("heading", { level: 3 }).textContent).toContain(`${i + 1}. ${PLAN_COPY.sections[id].title}`);
    });
  });

  it("keeps the first three sections and the priority actions open, with no button on their headings", async () => {
    await open(reportFrom(makeCatalogue(), fullRawPlan()));
    for (const id of ["summary", "rootCauses", "currentState", "actions"] as const) {
      expect(within(section(id)).queryByRole("button")).toBeNull();
    }
  });

  it("collapses the other six behind buttons with aria-expanded, and opens one on a click", async () => {
    const { user } = await open(reportFrom(makeCatalogue(), fullRawPlan()));
    for (const id of ["migration", "testing", "deployment", "roadmap", "risks", "decision"] as const) {
      const button = within(section(id)).getByRole("button");
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(document.getElementById(button.getAttribute("aria-controls") as string)?.hidden).toBe(true);
    }
    const migration = within(section("migration")).getByRole("button");
    await user.click(migration);
    expect(migration.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(migration.getAttribute("aria-controls") as string)?.hidden).toBe(false);
    await user.click(migration);
    expect(migration.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows a ghost line of at most 15 words under every heading", async () => {
    await open(reportFrom(makeCatalogue(), fullRawPlan()));
    for (const id of ORDER) {
      const words = screen.getByTestId(`plan-ghost-${id}`).textContent!.trim().split(/\s+/);
      expect(words.length).toBeLessThanOrEqual(15);
    }
  });

  it("says plainly that there is not enough evidence for a section with no valid item, and invents nothing", async () => {
    await open(reportFrom(makeCatalogue(), fullRawPlan({ testing: [] })));
    expect(within(section("testing")).getByText(PLAN_COPY.notEnough)).toBeTruthy();
    expect(within(section("migration")).queryByText(PLAN_COPY.notEnough)).toBeNull();
  });

  it("shows the roadmap phases and the works or broken state of each current-state item", async () => {
    await open(reportFrom(makeCatalogue(), fullRawPlan()));
    for (const label of Object.values(PLAN_COPY.phases)) expect(within(section("roadmap")).getByText(label)).toBeTruthy();
    expect(within(section("currentState")).getByText(PLAN_COPY.states.works)).toBeTruthy();
    expect(within(section("currentState")).getByText(PLAN_COPY.states.broken)).toBeTruthy();
  });

  it("shows the code's recommendation beside the AI verdict when the verdict is allowed", async () => {
    const c = makeCatalogue({ vitals: { status: "dead" }, community: communityWith("dead", 3) });
    await open(reportFrom(c, fullRawPlan({ decision: { verdict: "fork", reasons: [{ text: "A fork is ahead of the original.", evidence: ["STATUS"] }] } })));
    expect(screen.getByTestId("plan-decision-code").textContent).toContain(PLAN_COPY.decision.recommendation);
    expect(screen.getByTestId("plan-decision-ai").textContent).toContain(PLAN_COPY.decision.verdict);
    expect(screen.queryByTestId("plan-decision-conflict")).toBeNull();
  });

  it("drops a verdict that contradicts the code and says so plainly, keeping the code's line", async () => {
    const c = makeCatalogue({ vitals: { status: "dead" }, community: communityWith("dead", 3) });
    await open(reportFrom(c, fullRawPlan({ decision: { verdict: "replace", reasons: [{ text: "Use something else.", evidence: ["STATUS"] }] } })));
    expect(screen.getByTestId("plan-decision-conflict").textContent).toBe(PLAN_COPY.decision.conflict);
    expect(screen.queryByTestId("plan-decision-ai")).toBeNull();
    expect(screen.getByTestId("plan-decision-code")).toBeTruthy();
  });

  it("has no accessibility violations with six sections collapsed, and with all open", async () => {
    const { user, container } = await open(reportFrom(makeCatalogue(), fullRawPlan()));
    await expectNoA11yViolations(container);
    for (const id of ["migration", "testing", "deployment", "roadmap", "risks", "decision"] as const) await user.click(within(section(id)).getByRole("button"));
    await expectNoA11yViolations(container);
  });
});