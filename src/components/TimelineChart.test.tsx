import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { TimelineChart } from "./TimelineChart";

const DATA = [
  { year: 2022, commits: 0 },
  { year: 2023, commits: 10 },
  { year: 2024, commits: 40 },
  { year: 2025, commits: 20 },
  { year: 2026, commits: 0 },
];

describe("TimelineChart", () => {
  it("draws one bar per year, including years with zero commits, in plain SVG", () => {
    const { container } = render(<TimelineChart data={DATA} sampleCommits={70} limitReached={false} />);
    const bars = [...container.querySelectorAll("rect")];
    expect(bars).toHaveLength(5);
    const heights = bars.map((b) => Number(b.getAttribute("height")));
    expect(heights[0]).toBe(0);
    expect(heights[4]).toBe(0);
    expect(heights[2]).toBeGreaterThan(heights[3]!);
    expect(heights[3]).toBeGreaterThan(heights[1]!);
    expect(heights[2]! / heights[3]!).toBeCloseTo(2, 1);
  });

  it("labels every year and count", () => {
    const { container } = render(<TimelineChart data={DATA} sampleCommits={70} limitReached={false} />);
    const labels = [...container.querySelectorAll("text")].map((t) => t.textContent);
    expect(labels).toEqual(["0", "2022", "10", "2023", "40", "2024", "20", "2025", "0", "2026"]);
  });

  it("gives the chart a name and a table with the same numbers", () => {
    render(<TimelineChart data={DATA} sampleCommits={70} limitReached={false} />);
    expect(screen.getByRole("img", { name: /commits per year, 2022 to 2026/i })).toBeTruthy();
    const table = screen.getByRole("table", { name: "Commits per year" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["20220", "202310", "202440", "202520", "20260"]);
  });

  it("says when the 100-commit limit may hide older years", () => {
    render(<TimelineChart data={DATA} sampleCommits={100} limitReached />);
    expect(screen.getByText(/latest 100 commits/)).toBeTruthy();
    expect(screen.getByText(/older years may look emptier/)).toBeTruthy();
  });

  it("does not claim a limit when there is none", () => {
    render(<TimelineChart data={DATA} sampleCommits={70} limitReached={false} />);
    expect(screen.queryByText(/older years may look emptier/)).toBeNull();
  });

  it("handles a repository with no commits without NaN in the drawing", () => {
    const zero = DATA.map((d) => ({ ...d, commits: 0 }));
    const { container } = render(<TimelineChart data={zero} sampleCommits={0} limitReached={false} />);
    expect(screen.getByText(/returned no commits/)).toBeTruthy();
    expect(container.innerHTML).not.toContain("NaN");
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<TimelineChart data={DATA} sampleCommits={70} limitReached={false} />);
    await expectNoA11yViolations(container);
  });
});
