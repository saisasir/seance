import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations, mockScreen, openCard } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";

// .kiro/specs/report-layout, Plan G on a phone. Was: every card folded into a bar and a tap opened it, one long column.
// Now: the cards have short versions, two sit in each row, "Show more" opens one card across the whole row, and only
// one card is open at a time.
afterEach(() => {
  vi.unstubAllGlobals();
});
const renderPhone = (overrides: Parameters<typeof reportFixture>[0] = { status: "dead" }) => {
  mockScreen({ phone: true });
  return render(<DeathCertificate report={reportFixture(overrides)} />);
};
const card = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
const GROUPS = ["report-cards", "report-fix", "report-people", "report-more"];

describe("the report on a phone", () => {
  it("folds nothing: every card keeps its heading, its content and no fold button", () => {
    renderPhone();
    expect(document.querySelectorAll("[data-folded]")).toHaveLength(0);
    expect(document.querySelectorAll("h2 button")).toHaveLength(0);
    for (const id of ["signals", "timeline", "vitals", "purpose", "broke", "forks", "community", "ecosystem", "plan", "alternatives", "evidence"]) {
      expect(within(card(id)).getByRole("heading", { level: 2 })).toBeTruthy();
    }
    expect(card("vitals").textContent).toContain("Unanswered issues");
  });
  it("puts two cards in each row, and three on a wide screen", () => {
    renderPhone();
    for (const testId of GROUPS) {
      const grid = screen.getByTestId(testId);
      expect(grid.className, testId).toContain("grid-cols-2");
      expect(grid.className, testId).toContain("xl:grid-cols-3");
    }
  });
  it("makes the cards in a row the same height", () => {
    renderPhone();
    for (const testId of GROUPS) expect(screen.getByTestId(testId).className, testId).toContain("items-stretch");
  });
  it("opens one card across the whole row with Show more, and closes it with Show less", () => {
    renderPhone();
    openCard(card("signals"));
    expect(card("signals").getAttribute("data-wide")).toBe("true");
    expect(card("signals").className).toContain("col-span-full");
    fireShowLess(card("signals"));
    expect(card("signals").getAttribute("data-wide")).toBeNull();
  });
  it("opens only one card at a time: opening a second card closes the first", () => {
    renderPhone();
    openCard(card("signals"));
    openCard(card("vitals"));
    expect(card("vitals").getAttribute("data-wide")).toBe("true");
    expect(card("signals").getAttribute("data-wide")).toBeNull();
    expect(document.querySelectorAll('[data-wide="true"]')).toHaveLength(1);
  });
  it("has no accessibility violations closed or open", async () => {
    const { container } = renderPhone();
    await expectNoA11yViolations(container);
    openCard(card("vitals"));
    await expectNoA11yViolations(container);
  });
  it("keeps the same short cards for a report with no coroner's notes", () => {
    renderPhone({ status: "alive" });
    expect(document.querySelectorAll("[data-folded]")).toHaveLength(0);
    expect(card("signals")).toBeTruthy();
  });
});
// Was a describe block for the thin summary bar that showed after the verdict scrolled away. Plan G: the status and the
// score live in the one report bar that is always on screen. See ReportBar.test.tsx.

function fireShowLess(el: HTMLElement) {
  fireEvent.click(within(el).getByRole("button", { name: "Show less" }));
}
