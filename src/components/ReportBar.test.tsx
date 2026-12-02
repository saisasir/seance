import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATUS_COPY } from "@/lib/copy";
import { mockIntersectionObserver, mockReducedMotion, mockScreen } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";
import { JUMP_GAP_PX, ReportBarProvider } from "./ReportBar";

// .kiro/specs/report-layout, Plan G: ONE bar stays on screen while you scroll. It holds the status, the score, the date
// and the jump buttons, and the button for the part you are reading is selected.
// Was a thin summary bar that appeared only after the verdict scrolled away, and a separate row of jump buttons.
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Stands in for the report page: two empty places in a bar, and the certificate that fills them. */
function Harness({ status = "dead" as "dead" | "alive" }) {
  const [summary, setSummary] = useState<HTMLElement | null>(null);
  const [chips, setChips] = useState<HTMLElement | null>(null);
  return (
    <ReportBarProvider summary={summary} chips={chips}>
      <nav aria-label="Report navigation" data-testid="bar" />
      <div data-testid="slot-summary" ref={setSummary} />
      <div data-testid="slot-chips" ref={setChips} />
      <DeathCertificate report={reportFixture({ status })} />
    </ReportBarProvider>
  );
}

const jumpLinks = () => within(screen.getByTestId("jump-nav")).getAllByRole("link");
const selected = () => jumpLinks().filter((a) => a.getAttribute("aria-current") === "true").map((a) => a.textContent);

describe("the report bar", () => {
  it("shows the status, the score and the date in the bar", () => {
    mockScreen({ phone: false });
    render(<Harness />);
    const slot = screen.getByTestId("slot-summary");
    expect(slot.textContent).toContain(STATUS_COPY.dead.badge);
    expect(slot.textContent).toMatch(/Revival Score \d+\/100/);
    expect(slot.textContent).toContain(STATUS_COPY.dead.timeLabel);
    // The summary sits in the bar, once. It is not repeated inside the certificate.
    expect(screen.getAllByText(/Revival Score \d+\/100/)).toHaveLength(1);
  });
  it("uses the words of the status it is showing, never the dead ones for a living project", () => {
    mockScreen({ phone: false });
    render(<Harness status="alive" />);
    const text = screen.getByTestId("slot-summary").textContent ?? "";
    expect(text).toContain(STATUS_COPY.alive.badge);
    expect(text).toContain(STATUS_COPY.alive.timeLabel);
    expect(text).not.toContain(STATUS_COPY.dead.badge);
  });
  it("puts the jump buttons in the bar, so they stay on screen", () => {
    mockScreen({ phone: false });
    render(<Harness />);
    expect(within(screen.getByTestId("slot-chips")).getByTestId("jump-nav")).toBeTruthy();
  });
  it("shows the jump buttons in the page, and no summary, where there is no bar", () => {
    mockScreen({ phone: false });
    render(<DeathCertificate report={reportFixture({ status: "dead" })} />);
    expect(screen.getByTestId("jump-nav")).toBeTruthy();
    expect(screen.queryByTestId("summary-bar")).toBeNull();
  });
});

describe("the selected jump button", () => {
  it("starts on Overview", () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    render(<Harness />);
    expect(selected()).toEqual(["Overview"]);
  });
  it("follows the part of the page being read", () => {
    mockScreen({ phone: false });
    const io = mockIntersectionObserver();
    render(<Harness />);
    io.report({ isIntersecting: true, top: 100, id: "group-panel-health" });
    expect(selected()).toEqual(["Health"]);
    io.report({ isIntersecting: false, top: -500, id: "group-panel-health" });
    io.report({ isIntersecting: true, top: 100, id: "section-community" });
    expect(selected()).toEqual(["Community"]);
  });
  it("selects a button the moment it is tapped, before the page has scrolled", async () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Recovery plan" }));
    expect(selected()).toEqual(["Recovery plan"]);
  });
  it("selects exactly one button at a time", async () => {
    mockScreen({ phone: false });
    const io = mockIntersectionObserver();
    render(<Harness />);
    io.report({ isIntersecting: true, top: 100, id: "section-ecosystem" });
    io.report({ isIntersecting: true, top: 120, id: "section-plan" });
    expect(selected()).toHaveLength(1);
  });
  it("still works where the browser has no IntersectionObserver", () => {
    mockScreen({ phone: false });
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<Harness />);
    expect(selected()).toEqual(["Overview"]);
  });
});

// Was a plain in-page link, which left the card under the bar (the bar is taller on a phone) and, for some cards, did not
// seem to move at all. Now the page scrolls so the card starts just under the bar, whatever height the bar has.
describe("a jump button", () => {
  function rects(barBottom: number, tops: Record<string, number>) {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const key = this.getAttribute("data-testid") === "bar" ? "bar" : (this.getAttribute("data-section") ?? this.getAttribute("data-group") ?? "");
      const top = key === "bar" ? 0 : (tops[key] ?? 0);
      const bottom = key === "bar" ? barBottom : top + 100;
      return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
  }
  it("scrolls so the card starts just under the bar", async () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    rects(150, { community: 600 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Community" }));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ top: 600 - 150 - JUMP_GAP_PX, behavior: "auto" });
  });
  // mockScreen says the visitor asked for reduced motion, so the jump is instant ("auto"). Without that request it is smooth.
  it("scrolls smoothly unless the visitor asked for reduced motion", async () => {
    mockReducedMotion(false);
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    rects(150, { community: 600 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Community" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 438, behavior: "smooth" });
  });
  it("leaves more room when the bar is taller, as it is on a phone", async () => {
    mockScreen({ phone: true });
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    rects(230, { ecosystem: 900 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Ecosystem" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 900 - 230 - JUMP_GAP_PX, behavior: "auto" });
  });
  it("scrolls to a group as well as to a card", async () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    rects(150, { health: 800 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Health" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 800 - 150 - JUMP_GAP_PX, behavior: "auto" });
  });
  it("never scrolls above the top of the page", async () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    rects(150, { hero: 0 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Overview" }));
    expect(scrollTo.mock.calls[0]?.[0].top).toBeGreaterThanOrEqual(0);
  });
  it("keeps the tapped button selected while the page scrolls, even when the page reports another part", async () => {
    mockScreen({ phone: false });
    const io = mockIntersectionObserver();
    vi.stubGlobal("scrollTo", vi.fn());
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Recovery plan" }));
    io.report({ isIntersecting: true, top: 100, id: "section-community" });
    expect(selected()).toEqual(["Recovery plan"]);
  });
  it("lets the browser do its own jump when the part is not on the page", async () => {
    mockScreen({ phone: false });
    mockIntersectionObserver();
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const user = userEvent.setup();
    render(<Harness />);
    document.getElementById("section-plan")?.remove();
    const link = within(screen.getByTestId("jump-nav")).getByRole("link", { name: "Recovery plan" });
    const proceed = fireEvent.click(link);
    expect(proceed).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
    void user;
  });
});
