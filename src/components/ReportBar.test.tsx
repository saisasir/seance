import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATUS_COPY } from "@/lib/copy";
import { mockIntersectionObserver, mockScreen } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";
import { ReportBarProvider } from "./ReportBar";

// .kiro/specs/report-layout, Plan G: ONE bar stays on screen while you scroll. It holds the status, the score, the date
// and the jump buttons, and the button for the part you are reading is selected.
// Was a thin summary bar that appeared only after the verdict scrolled away, and a separate row of jump buttons.
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Stands in for the report page: two empty places in a bar, and the certificate that fills them. */
function Harness({ status = "dead" as "dead" | "alive" }) {
  const [summary, setSummary] = useState<HTMLElement | null>(null);
  const [chips, setChips] = useState<HTMLElement | null>(null);
  return (
    <ReportBarProvider summary={summary} chips={chips}>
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
