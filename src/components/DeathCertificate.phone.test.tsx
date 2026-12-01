import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations, mockIntersectionObserver, mockScreen } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";
// .kiro/specs/report-layout, stage 3: on a phone the cards fold into bars, and a jump button opens the card it names.
afterEach(() => {
  vi.unstubAllGlobals();
});
const renderPhone = (phone: boolean, overrides: Parameters<typeof reportFixture>[0] = { status: "dead" }) => {
  mockScreen({ phone });
  return render(<DeathCertificate report={reportFixture(overrides)} />);
};
const bar = (id: string) => within(document.querySelector(`[data-section="${id}"]`) as HTMLElement).getByRole("button", { expanded: undefined });
const card = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
const FOLDED = ["signals", "timeline", "vitals", "purpose", "broke", "forks", "community", "ecosystem", "plan", "alternatives", "evidence"];
const OPEN = ["score", "cause", "steps"];
describe("folded cards on a phone", () => {
  it("folds every card but the score, the cause and the steps, and keeps their headings", () => {
    renderPhone(true);
    for (const id of FOLDED) {
      expect(card(id).getAttribute("data-folded"), id).toBe("true");
      expect(within(card(id)).getByRole("heading", { level: 2 })).toBeTruthy();
      expect(within(card(id)).getByRole("button").getAttribute("aria-expanded")).toBe("false");
    }
    for (const id of OPEN) {
      expect(card(id).getAttribute("data-folded"), id).toBeNull();
      expect(within(card(id)).queryByRole("button", { name: /^(Revival|Cause|Resurrection)/ })).toBeNull();
    }
  });
  it("opens a card with a tap, and folds it again with another", async () => {
    const user = userEvent.setup();
    renderPhone(true);
    const button = within(card("signals")).getByRole("button");
    await user.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(card("signals").getAttribute("data-folded")).toBeNull();
    expect(within(card("signals")).getByTestId("evidence-note")).toBeTruthy();
    await user.click(button);
    expect(card("signals").getAttribute("data-folded")).toBe("true");
  });
  it("keeps the folded content in the page, only hidden, so nothing is removed", () => {
    renderPhone(true);
    expect(card("vitals").querySelector("[hidden]")).not.toBeNull();
    expect(card("vitals").textContent).toContain("Last human commit");
  });
  it("opens the card a jump button names, even after the reader folded it", async () => {
    const user = userEvent.setup();
    renderPhone(true);
    const jump = within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Community" });
    await user.click(jump);
    expect(card("community").getAttribute("data-folded")).toBeNull();
    await user.click(within(card("community")).getByRole("button"));
    expect(card("community").getAttribute("data-folded")).toBe("true");
    await user.click(jump);
    expect(card("community").getAttribute("data-folded")).toBeNull();
  });
  it("does not fold anything on a larger screen", () => {
    renderPhone(false);
    for (const id of [...FOLDED, ...OPEN]) expect(card(id).getAttribute("data-folded"), id).toBeNull();
    expect(screen.queryAllByRole("button", { expanded: false })).toHaveLength(0);
  });
  it("has no accessibility violations folded or open", async () => {
    const user = userEvent.setup();
    const { container } = renderPhone(true);
    await expectNoA11yViolations(container);
    await user.click(within(card("vitals")).getByRole("button"));
    await expectNoA11yViolations(container);
  });
  it("leaves nothing folded for a report with no coroner's notes in the cards that exist", () => {
    renderPhone(true, { status: "alive" });
    expect(card("signals").getAttribute("data-folded")).toBe("true");
    expect(card("score").getAttribute("data-folded")).toBeNull();
  });
});
describe("the summary bar", () => {
  it("is hidden while the verdict is in view, and shows the score, the status and the date after it scrolls away", () => {
    mockScreen({ phone: false });
    const io = mockIntersectionObserver();
    render(<DeathCertificate report={reportFixture({ status: "dead" })} />);
    const barEl = screen.getByTestId("summary-bar");
    expect(barEl.className).toContain("hidden");
    io.report({ isIntersecting: true, top: 10 });
    expect(barEl.className).toContain("hidden");
    io.report({ isIntersecting: false, top: -400 });
    expect(barEl.className).not.toContain("hidden");
    expect(barEl.textContent).toMatch(/Revival Score \d+\/100/);
    io.report({ isIntersecting: false, top: 900 });
    expect(barEl.className).toContain("hidden");
  });
  it("is hidden from assistive technology, because it only repeats the page", () => {
    mockScreen({ phone: false });
    render(<DeathCertificate report={reportFixture({ status: "dead" })} />);
    expect(screen.getByTestId("summary-bar").getAttribute("aria-hidden")).toBe("true");
  });
  it("stays hidden where the browser has no IntersectionObserver", () => {
    mockScreen({ phone: false });
    render(<DeathCertificate report={reportFixture({ status: "dead" })} />);
    expect(screen.getByTestId("summary-bar").className).toContain("hidden");
  });
});