import { openCard } from "../../test/dom";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { daysAgo, vitalsFixture } from "../../test/fixtures";
import { TIMELINE_COPY } from "@/lib/copy";
import type { VitalSigns } from "@/lib/schemas";
import { CommitReadings, DeathTimeline } from "./DeathTimeline";
// .kiro/specs/death-timeline, Requirement 8: readable without the chart, honest about what is known.
const vitals = (overrides: Partial<VitalSigns> = {}): VitalSigns => ({ ...vitalsFixture(), ...overrides });
describe("DeathTimeline", () => {
  it("lists the dated events as an ordered list with the date, the label and the source", async () => {
    const { container } = render(
      <DeathTimeline vitals={vitals({ lastRealCommitDate: daysAgo(300), lastReleaseDate: daysAgo(500), metadata: { ...vitalsFixture().metadata, createdAt: "2015-03-01T00:00:00Z" } })} />,
    );
    const list = screen.getByTestId("timeline-events");
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items[0]?.textContent).toContain("March 1, 2015: Repository created");
    expect(items[0]?.textContent).toContain("Verified. Source: GitHub repository record.");
    expect(items.map((i) => i.getAttribute("data-event"))).toEqual(expect.arrayContaining(["created", "last-release", "last-commit"]));
    expect(container.querySelector("time")?.getAttribute("datetime")).toBe("2015-03-01");
    await expectNoA11yViolations(container);
  });
  it("shows what has no date, and never says none found for a signal GitHub did not answer", () => {
    render(<DeathTimeline vitals={vitals({ archived: true, lastReleaseDate: null, unavailableSignals: ["release"] })} />);
    // Was in view at once. Plan G: the undated facts open with "Show more".
    openCard(document.body);
    const undated = screen.getByTestId("timeline-undated");
    expect(undated.textContent).toContain("Archived on GitHub, so it is read-only. GitHub does not say when.");
    expect(undated.textContent).toContain("Latest release: unknown. GitHub did not answer.");
    expect(undated.textContent).not.toContain("Latest release: none found");
  });
  // Was inside DeathTimeline. The readings now sit under the commits chart, in CommitReadings.
  it("labels the trends as readings of a sample, and says they are not a date of death", () => {
    render(<CommitReadings vitals={vitals()} />);
    expect(screen.getByTestId("timeline-basis").textContent).toContain("Inferred from a sample of");
    expect(screen.getByTestId("timeline-basis").textContent).toContain(TIMELINE_COPY.inferred);
    expect(within(screen.getByTestId("timeline-trends")).getAllByRole("listitem").length).toBeGreaterThan(0);
  });
  it("states the quiet period in days", () => {
    render(<DeathTimeline vitals={vitals({ daysSinceLastActivity: 800, activitySource: "commit" })} />);
    expect(screen.getByTestId("timeline-quiet").textContent).toBe("800 days since the freshest activity (the last human commit).");
  });
  it("says no trend can be read when the sample holds no commit, and shows no trend list", () => {
    render(<CommitReadings vitals={vitals({ commitsPerYear: [2022, 2023, 2024, 2025, 2026].map((year) => ({ year, commits: 0 })) })} />);
    expect(screen.queryByTestId("timeline-trends")).toBeNull();
    expect(screen.getByTestId("timeline-basis").textContent).toContain("no trend can be read");
  });
  it("never claims a death", () => {
    const { container } = render(<DeathTimeline vitals={vitals({ archived: true })} />);
    expect(container.textContent).not.toMatch(/\b(died|death of|abandoned)\b/i);
  });
});
describe("the timeline card and the readings are separate", () => {
  it("keeps the readings out of the timeline card", () => {
    render(<DeathTimeline vitals={vitals()} />);
    expect(screen.queryByTestId("timeline-trends")).toBeNull();
    expect(screen.queryByTestId("timeline-basis")).toBeNull();
  });
  it("shows the readings under the commits chart, in the card of the chart", async () => {
    const { container } = render(<CommitReadings vitals={vitals()} />);
    expect(screen.getByTestId("commit-readings")).toBeTruthy();
    await expectNoA11yViolations(container);
  });
});