import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, openCard } from "../../test/dom";
import { deadVitalsFixture, NOW, vitalsFixture } from "../../test/fixtures";
import { buildReleaseReport, type ReleaseReport } from "@/lib/releaseHistory";
import type { GitHubReleaseListItem, VitalSigns } from "@/lib/schemas";
import { DeathTimeline } from "./DeathTimeline";
import { TimelineHistory } from "./TimelineHistory";
import type { PartState } from "./usePart";

// .kiro/specs/timeline-history, Requirements 3 to 8.
const item = (tag: string, published: string): GitHubReleaseListItem => ({ tag_name: tag, name: null, published_at: published, prerelease: false, draft: false });
const ready = (items: GitHubReleaseListItem[] | null): PartState<ReleaseReport> => ({
  status: "ready",
  value: buildReleaseReport({ owner: "acme", repo: "widget" }, items, NOW),
});
const releases = [item("v1.0.0", "2022-01-01T00:00:00Z"), item("v1.1.0", "2022-06-01T00:00:00Z"), item("v2.0.0", "2024-03-01T00:00:00Z"), item("v2.1.0", "2025-01-05T00:00:00Z")];

describe("TimelineHistory", () => {
  it("shows dated, linked releases, the last release, and a chart with a table", async () => {
    const { container } = render(<TimelineHistory vitals={vitalsFixture()} releases={ready(releases)} />);
    expect(screen.getByTestId("history-last-release").textContent).toBe("Last release: January 5, 2025.");
    const list = screen.getByTestId("history-release-events");
    expect(list.tagName).toBe("OL");
    const links = within(list).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "https://github.com/acme/widget/releases/tag/v1.1.0",
      "https://github.com/acme/widget/releases/tag/v2.0.0",
      "https://github.com/acme/widget/releases/tag/v2.1.0",
    ]);
    const table = within(screen.getByTestId("chart-releases")).getByRole("table", { hidden: true });
    const rows = within(table).getAllByRole("row", { hidden: true }).slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["20222", "20230", "20241", "20251"]);
    await expectNoA11yViolations(container);
  });
  it("says plainly that no releases were found", () => {
    render(<TimelineHistory vitals={vitalsFixture()} releases={ready([])} />);
    expect(screen.getByTestId("history-releases-state").textContent).toBe("No releases found.");
    expect(screen.queryByTestId("chart-releases")).toBeNull();
  });
  it("says the release list is unavailable, never 'No releases found'", () => {
    render(<TimelineHistory vitals={vitalsFixture()} releases={ready(null)} />);
    const el = screen.getByTestId("history-releases-state");
    expect(el.getAttribute("data-state")).toBe("unavailable");
    expect(el.textContent).not.toContain("No releases found");
    expect(el.textContent).toContain("Try again");
  });
  it("says what happened and what to do when the part failed to load, and while it loads", () => {
    const { rerender } = render(<TimelineHistory vitals={vitalsFixture()} releases={{ status: "error" }} />);
    expect(screen.getByTestId("history-releases-error").textContent).toMatch(/could not be loaded.*Reload the page/);
    rerender(<TimelineHistory vitals={vitalsFixture()} releases={{ status: "loading" }} />);
    expect(screen.getByRole("status").textContent).toContain("Digging up");
  });
  it("says the limit when GitHub returned 100 releases", () => {
    const many = Array.from({ length: 100 }, (_, i) => item(`v${i}`, "2024-01-01T00:00:00Z"));
    render(<TimelineHistory vitals={vitalsFixture()} releases={ready(many)} />);
    expect(screen.getByTestId("history-releases").textContent).toContain("Showing the latest 100 releases.");
  });
  it("never shows an archive date, only the last push as the nearest fact", () => {
    const { container } = render(<TimelineHistory vitals={deadVitalsFixture()} releases={ready([])} />);
    const note = screen.getByTestId("history-archive").textContent ?? "";
    expect(note).toContain("GitHub does not give the date a repository was archived.");
    expect(note).toContain("June 5, 2026");
    expect(container.textContent).not.toMatch(/archived on [A-Z][a-z]+ \d/i);
  });
  it("hides the archive section for a repository that is not archived", () => {
    render(<TimelineHistory vitals={vitalsFixture()} releases={ready([])} />);
    expect(screen.queryByTestId("history-archive")).toBeNull();
  });
  it("labels the contributor chart as inferred from a sample, and says unknown for a saved report", () => {
    const { rerender } = render(<TimelineHistory vitals={vitalsFixture()} releases={ready([])} />);
    expect(screen.getByRole("heading", { name: /Contributors per year/ }).textContent).toContain("(Inferred)");
    expect(screen.getByRole("heading", { name: /Release history/ }).textContent).toContain("(Verified)");
    expect(screen.getByTestId("history-contributors").textContent).toContain("from a sample of the latest");
    const { authorsPerYear: _gone, ...rest } = vitalsFixture();
    rerender(<TimelineHistory vitals={rest as VitalSigns} releases={ready([])} />);
    expect(screen.getByTestId("history-contributors-unknown").textContent).toContain("unknown");
    expect(screen.queryByTestId("chart-contributors")).toBeNull();
  });
  it("shows issue and pull request numbers as dated facts and says no history is collected", () => {
    render(<TimelineHistory vitals={vitalsFixture()} releases={ready([])} />);
    expect(screen.getByTestId("history-issues").textContent).toContain("On June 15, 2026:");
    expect(screen.getByTestId("history-issues").textContent).toContain("not collected");
    expect(screen.getByTestId("history-pulls").textContent).toContain("open pull request");
  });
});

describe("DeathTimeline with the release history", () => {
  it("shows the history only after Show more, and keeps the old timeline unchanged without it", () => {
    const { rerender } = render(<DeathTimeline vitals={vitalsFixture()} releases={ready(releases)} />);
    expect(screen.queryByTestId("timeline-history")).toBeNull();
    openCard(document.body);
    expect(screen.getByTestId("timeline-history")).toBeTruthy();
    rerender(<DeathTimeline vitals={vitalsFixture()} />);
    expect(screen.queryByTestId("timeline-history")).toBeNull();
  });
});
