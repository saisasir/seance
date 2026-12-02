import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, openCard } from "../../test/dom";
import { vitalsFixture } from "../../test/fixtures";
import { SIMULATOR_COPY } from "@/lib/copy";
import { revivalScore } from "@/lib/score";
import type { VitalSigns } from "@/lib/schemas";
import { scoreInputsFrom } from "@/lib/simulator";
import { Simulator } from "./Simulator";
// .kiro/specs/resurrection-simulator, Requirements 4, 5, 7 and 9.
function dead(overrides: Partial<VitalSigns> = {}): VitalSigns {
  const base = vitalsFixture();
  const v: VitalSigns = {
    ...base,
    status: "dead",
    daysSinceLastActivity: 2000,
    percentUnansweredIssues: 80,
    issueCloseRate: 20,
    activeForkCount: 1,
    hasLicense: false,
    archived: true,
    backlog: { ...base.backlog, openIssues: 12, openPullRequests: 3 },
    ciStatus: "failing",
    ...overrides,
  };
  return { ...v, revival: revivalScore(scoreInputsFrom(v), "dead") };
}
describe("Simulator", () => {
  it("starts at the real score with nothing ticked, and says it is hypothetical", async () => {
    const v = dead();
    const { container } = render(<Simulator vitals={v} />);
    expect(screen.getByTestId("simulator-hypothetical").textContent).toBe(SIMULATOR_COPY.hypothetical);
    const result = screen.getByTestId("simulator-result");
    expect(result.textContent).toContain(`${SIMULATOR_COPY.real}: ${v.revival.score}.`);
    expect(result.textContent).toContain(`${SIMULATOR_COPY.simulated}: ${v.revival.score}`);
    expect(result.textContent).toContain(SIMULATOR_COPY.noChange);
    expect(result.getAttribute("aria-live")).toBe("polite");
    await expectNoA11yViolations(container);
  });
  it("shows the new score, the gain and the parts that moved when fixes are ticked", async () => {
    const user = userEvent.setup();
    const v = dead();
    render(<Simulator vitals={v} />);
    await user.click(screen.getByRole("checkbox", { name: /Add a license/ }));
    await user.click(screen.getByRole("checkbox", { name: /Get the CI passing/ }));
    const result = screen.getByTestId("simulator-result");
    expect(result.textContent).toContain(`${SIMULATOR_COPY.simulated}: ${v.revival.score + 20}`);
    expect(result.textContent).toContain(SIMULATOR_COPY.gain(20));
    const parts = within(screen.getByTestId("simulator-parts")).getAllByRole("listitem");
    expect(parts.map((p) => p.getAttribute("data-part")).sort()).toEqual(["ci", "license"]);
  });
  it("changes only the simulated result, never the real score it was given", async () => {
    const user = userEvent.setup();
    const v = dead();
    const before = v.revival.score;
    render(<Simulator vitals={v} />);
    // Was all seven fixes in view. Plan G: five, and "Show more (2)" opens the other two.
    openCard(document.body);
    await user.click(screen.getByRole("checkbox", { name: /Unarchive/ }));
    expect(v.revival.score).toBe(before);
    expect(screen.getByTestId("simulator-result").textContent).toContain(`${SIMULATOR_COPY.real}: ${before}.`);
  });
  it("says test coverage is not measured, and the score does not move", async () => {
    const user = userEvent.setup();
    const v = dead();
    render(<Simulator vitals={v} />);
    openCard(document.body);
    expect(screen.getByTestId("note-test-coverage").textContent).toBe("Not measured: Séance does not measure test coverage, so this changes nothing.");
    await user.click(screen.getByRole("checkbox", { name: /Improve test coverage/ }));
    const result = screen.getByTestId("simulator-result");
    expect(result.textContent).toContain(`${SIMULATOR_COPY.simulated}: ${v.revival.score}`);
    expect(result.textContent).toContain(SIMULATOR_COPY.noChange);
  });
  it("disables a fix that could change nothing and says why", () => {
    render(<Simulator vitals={dead({ hasLicense: true })} />);
    const box = screen.getByRole("checkbox", { name: /Add a license/ });
    expect((box as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("note-license").textContent).toBe("Not available: It already has a license.");
  });
  it("clears the ticks", async () => {
    const user = userEvent.setup();
    render(<Simulator vitals={dead()} />);
    await user.click(screen.getByRole("checkbox", { name: /Add a license/ }));
    await user.click(screen.getByRole("button", { name: SIMULATOR_COPY.reset }));
    expect((screen.getByRole("checkbox", { name: /Add a license/ }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByTestId("simulator-result").textContent).toContain(SIMULATOR_COPY.noChange);
  });
  it("turns itself off, with a next step, when the score cannot be rebuilt", () => {
    const v = dead();
    render(<Simulator vitals={{ ...v, revival: { ...v.revival, score: v.revival.score + 1 } }} />);
    expect(screen.getByTestId("simulator-off").textContent).toBe(SIMULATOR_COPY.off);
    expect(screen.queryByTestId("simulator")).toBeNull();
    expect(SIMULATOR_COPY.off).toContain("Read the score breakdown");
  });
  it("uses a labelled group of checkboxes", () => {
    render(<Simulator vitals={dead()} />);
    expect(screen.getByRole("group", { name: SIMULATOR_COPY.groupLabel })).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(5);
    openCard(document.body);
    expect(screen.getAllByRole("checkbox")).toHaveLength(7);
  });
});
