import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, mockReducedMotion, openCard } from "../../test/dom";
import { reportFixture, vitalsOnlyReportFixture } from "../../test/fixtures";
import { NOTHING_BROKEN } from "@/lib/autopsyChecks";
import {
  AI_NOTES_UNAVAILABLE,
  AI_REASON_COPY,
  DOWNLOAD_UNAVAILABLE,
  ghostLine,
  SCORE_EXPLAINER,
  SCORE_LIMITS_NOTE,
} from "@/lib/copy";
import { AI_FAILURE_REASONS } from "@/lib/errors";
import type { Report } from "@/lib/report";
import { DeathCertificate } from "./DeathCertificate";

const complete = (): Report =>
  reportFixture(
    {
      status: "complete",
      statusReasons: [
        "The last human commit was 1,300 days ago, but nothing in the data points to decay.",
        "There are no open issues or pull requests waiting for an answer.",
      ],
      lastRealCommitDate: "2023-01-03T10:00:00.000Z",
      revival: {
        score: 56,
        label: "Complete, resting peacefully",
        // Was the six-part breakdown (recency, 15 for forks and not archived). signal-depth: seven parts.
        breakdown: { activity: 6, issues: 10, forks: 0, license: 10, noBacklog: 15, notArchived: 10, ci: 5 },
      },
    },
    { whatBrokeIt: [NOTHING_BROKEN], causeOfDeath: "The project does one small job and does it well. Nothing is waiting for a fix." },
  );

function renderReport(report: Report) {
  mockReducedMotion(true);
  return render(<DeathCertificate report={report} />);
}

const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
const openScoreParts = () => fireEvent.click(within(section("score")).getByRole("button", { name: /^See the 7 parts/ }));
const h2s = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

describe("status badge", () => {
  it.each([
    ["dead", "Status: Dead"],
    ["complete", "Status: Complete"],
    ["alive", "Status: Alive"],
  ] as const)("shows %s as %s, in words", (status, text) => {
    renderReport(reportFixture({ status }));
    expect(screen.getByTestId("status-badge").textContent).toBe(text);
  });

  it("lists the status reasons under the header", () => {
    renderReport(complete());
    expect(within(screen.getByTestId("status-reasons")).getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("complete layout", () => {
  it("uses a calm card instead of the tombstone, and calm titles", () => {
    renderReport(complete());
    expect(document.querySelector('[data-card="calm"]')).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Certificate of Completionacme/widget");
    // Was Why it is quiet first and Health score fifth. report-layout: the score and the verdict come first.
    expect(h2s()).toEqual([
      "Health score",
      "Why it is quiet",
      "Status evidence",
      "Commits per year",
      "Vital signs",
      "What it was meant to do",
      "What is broken",
      "Next steps",
      "Living forks",
      "Ecosystem record",
      "Recovery plan",
      "Community fixes waiting",
      "Code study",
      "Modern alternatives",
      "Evidence",
    ]);
    expect(section("header").textContent).toContain("Resting since");
    expect(section("header").textContent).toContain("January 3, 2023");
    expect(section("header").textContent).not.toContain("Time of death");
  });

  it("shows the health score with the resting label, and nothing broken", () => {
    renderReport(complete());
    expect(within(section("score")).getByRole("img", { name: "Health score gauge" })).toBeTruthy();
    expect(within(section("score")).getByTestId("gauge-label").textContent).toBe("Complete, resting peacefully");
    expect(within(section("broke")).getAllByRole("listitem").map((li) => li.textContent)).toEqual([NOTHING_BROKEN]);
  });

  it("uses the calm ghost lines", () => {
    renderReport(complete());
    // Was the ghost line of the cause card. Plan G: the two hero tiles have no ghost guide, and the case file carries the
    // header line, so that is the calm line to check.
    expect(section("header").querySelector("[data-ghost]")?.textContent).toBe(`Ghost guide says: ${ghostLine("header", "complete")}`);
  });

  it("has no automated accessibility violations", async () => {
    const { container } = renderReport(complete());
    await expectNoA11yViolations(container);
  });
});

describe("alive layout", () => {
  it("shows proof of life and the last pulse", () => {
    renderReport(reportFixture({ status: "alive" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Proof of Lifeacme/widget");
    expect(h2s()[1]).toBe("Why it is still breathing");
    expect(section("header").textContent).toContain("Last pulse");
    expect(section("header").textContent).toContain("Since 2015");
  });

  it("never shows a time of death, even when the analyst gave one, and shows the last human commit instead", () => {
    const report = reportFixture(
      { status: "alive", lastRealCommitDate: "2026-06-05T09:00:00Z" },
      { timeOfDeath: { date: "2026-06-05", reason: "The analyst picked this date." } },
    );
    renderReport(report);
    const header = section("header").textContent;
    expect(header).not.toContain("Time of death");
    expect(header).not.toContain("The analyst picked this date.");
    expect(header).toContain("Last pulse");
    expect(header).toContain("June 5, 2026");
    expect(header).toContain("The date of the last human commit.");
  });
});

describe("score breakdown", () => {
  it("shows each part as points out of max, with the explainer and what the score cannot see", () => {
    // Was six parts. signal-depth: seven, and the Activity part names its source.
    renderReport(reportFixture({ status: "dead" }));
    openScoreParts();
    const breakdown = screen.getByTestId("score-breakdown");
    const rows = Object.fromEntries(
      within(breakdown)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(rows).toEqual({
      "Recent activityfrom last human commit": "25/25 points",
      "Issue health": "13/20 points",
      "Active forks": "4/10 points",
      License: "10/10 points",
      "No backlog": "5/15 points",
      "Not archived": "10/10 points",
      "CI on the default branch": "5/10 points",
    });
    expect(section("score").textContent).toContain(SCORE_EXPLAINER);
    expect(screen.getByTestId("score-limits").textContent).toBe(SCORE_LIMITS_NOTE);
  });

  it("says when the activity came from a release", () => {
    renderReport(reportFixture({ activitySource: "release" }));
    openScoreParts();
    expect(screen.getByTestId("activity-source").textContent).toBe("from last release");
  });
});

describe("status evidence (signal-depth)", () => {
  it("lists every signal with its direction in words, plus the strength badge and its note", () => {
    const report = reportFixture();
    renderReport(report);
    // Was a table with Signal, Finding and Reading columns. Now a list of cards, so it fits a narrow card and never
    // scrolls sideways. Each item still names the signal, the finding and the reading in words.
    // Was one list. report-layout stage 2: the first 4 are in the list and the rest are in a folded second list, so all
    // of them are in the page. The test id is on the wrapper of both.
    // Plan G: four one-line rows, and "Show more" opens every signal with its detail.
    openCard(section("signals"));
    const list = screen.getByTestId("status-evidence");
    expect(list.querySelector("ul")?.getAttribute("aria-label")).toBe("Signals the status rules weighed");
    const rows = [...list.querySelectorAll("li")];
    expect(rows).toHaveLength(report.vitals.statusEvidence.length);
    expect(rows[1]?.textContent).toContain("Last human commit");
    expect(rows[1]?.textContent).toContain("10 days ago");
    expect(rows[1]?.textContent).toContain("Sign of life");
    expect(rows.every((row) => row.getAttribute("data-direction") !== null)).toBe(true);
    expect(screen.getByTestId("evidence-note").textContent).toBe(report.vitals.evidenceNote);
    expect(screen.getByTestId("evidence-strength").textContent).toBe(`Evidence: ${report.vitals.evidenceStrength}`);
  });
});

describe("a report without the coroner's notes (signal-depth Requirement 5.3)", () => {
  it.each(AI_FAILURE_REASONS)("shows the numbers, hides the AI sections, and explains %s with a next step", (reason) => {
    renderReport(vitalsOnlyReportFixture({ status: "dead", statusReasons: ["Dead for a reason."] }, reason));
    const note = screen.getByRole("note");
    expect(note.textContent).toContain(AI_NOTES_UNAVAILABLE);
    expect(note.textContent).toContain(AI_REASON_COPY[reason].happened);
    expect(note.textContent).toContain(AI_REASON_COPY[reason].nextStep);
    // community-fixes and recovery-architect: these sections come from GitHub and from code, not from the
    // coroner's notes, so they stay when the notes are missing.
    expect(h2s()).toEqual([
      "Revival Score",
      "Status evidence",
      "Commits per year",
      "Vital signs",
      "Living forks",
      "Ecosystem record",
      "Recovery plan",
      "Community fixes waiting",
      "Code study",
    ]);
    for (const id of ["cause", "purpose", "broke", "steps", "alternatives", "evidence"]) {
      expect(document.querySelector(`[data-section="${id}"]`)).toBeNull();
    }
    expect(screen.queryByText(/Confidence:/)).toBeNull();
  });

  it("disables the RESURRECT.md download and says why", () => {
    renderReport(vitalsOnlyReportFixture());
    expect(screen.getByRole("button", { name: "Download RESURRECT.md" })).toHaveProperty("disabled", true);
    expect(section("header").textContent).toContain(DOWNLOAD_UNAVAILABLE);
  });

  it("uses the last GitHub activity as the date on a dead report, never an invented one", () => {
    renderReport(vitalsOnlyReportFixture({ status: "dead", lastRealCommitDate: "2021-04-02T00:00:00Z" }));
    expect(section("header").textContent).toContain("April 2, 2021");
    expect(section("header").textContent).toContain("The date of the last activity GitHub recorded.");
  });

  it("still links to the repository so the claims can be checked", () => {
    renderReport(vitalsOnlyReportFixture());
    expect(within(section("signals")).getByRole("link", { name: /acme\/widget on GitHub/ }).getAttribute("href")).toBe(
      "https://github.com/acme/widget",
    );
  });

  it("has no automated accessibility violations", async () => {
    const { container } = renderReport(vitalsOnlyReportFixture());
    await expectNoA11yViolations(container);
  });
});

describe("notices", () => {
  it("offers to analyze the original when the repository is a fork", () => {
    const parent = { fullName: "jekyll/jekyll", url: "https://github.com/jekyll/jekyll" };
    renderReport(reportFixture({ forkOf: { parent, source: parent } }));
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("This is a fork of jekyll/jekyll.");
    expect(within(note).getByRole("link", { name: "Analyze the original?" }).getAttribute("href")).toBe("/report/jekyll/jekyll");
  });

  it("names the canonical repository after a rename", () => {
    renderReport(reportFixture({ renamedFrom: "zeit/widget" }));
    expect(screen.getByRole("note").textContent).toContain("GitHub now calls this repository acme/widget. You asked for zeit/widget.");
  });

  it("links to the new home a moved README names", () => {
    renderReport(reportFixture({ status: "dead", movedTo: { fullName: "acme/widget-next", url: "https://github.com/acme/widget-next" } }));
    expect(within(screen.getByRole("note")).getByRole("link", { name: "Analyze the new home?" }).getAttribute("href")).toBe(
      "/report/acme/widget-next",
    );
  });

  it("keeps the link to the new home on an alive report, and says the README only mentions a move", () => {
    renderReport(
      reportFixture({
        status: "alive",
        statusReasons: ["The README mentions a move, but there was a human commit within the last year, so the project is still active."],
        movedTo: { fullName: "acme/widget-next", url: "https://github.com/acme/widget-next" },
      }),
    );
    expect(screen.getByTestId("status-badge").textContent).toBe("Status: Alive");
    const note = screen.getByRole("note");
    expect(note.textContent).toContain("The README mentions a move to acme/widget-next.");
    expect(note.textContent).not.toContain("moved to");
    expect(within(note).getByRole("link", { name: "Analyze the new home?" }).getAttribute("href")).toBe("/report/acme/widget-next");
    expect(within(screen.getByTestId("status-reasons")).getAllByRole("listitem")[0]?.textContent).toContain("still active");
  });

  it("says when the report is a saved example", () => {
    renderReport({ ...reportFixture(), savedExample: { savedAt: "2026-11-28T10:00:00Z" } });
    expect(screen.getByRole("note").textContent).toContain("Saved example report from November 28, 2026.");
  });

  it("shows no notes box when there is nothing to say", () => {
    renderReport(reportFixture());
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("alternatives", () => {
  it("labels unverified alternatives and links nothing for them", () => {
    renderReport(
      reportFixture({}, { modernAlternatives: [{ name: "Some Editor", oneLiner: "Search was down.", verified: false, url: null }] }),
    );
    const alts = section("alternatives");
    expect(alts.textContent).toContain("No verified alternatives found.");
    expect(within(screen.getByTestId("unverified-alternatives")).getByText("unverified")).toBeTruthy();
    expect(within(alts).queryAllByRole("link")).toHaveLength(0);
  });
});
describe("resurrection simulator", () => {
  // .kiro/specs/resurrection-simulator, Requirement 8: only a dead project gets a simulator.
  const shown = () => document.querySelector('[data-testid="simulator"], [data-testid="simulator-off"]') !== null;
  // Was inside the score section. The score card is narrow now, so the simulator sits in the row below the three cards.
  it("appears for a dead project, in the row below the score card", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(shown()).toBe(true);
    expect(section("score").querySelector('[data-testid="simulator"], [data-testid="simulator-off"]')).toBeNull();
    expect(screen.getByTestId("report-tools").querySelector('[data-testid="simulator"], [data-testid="simulator-off"]')).not.toBeNull();
  });
  it.each(["alive", "complete"] as const)("does not appear for a %s project, whose score reads as health", (status) => {
    renderReport(reportFixture({ status }));
    expect(shown()).toBe(false);
  });
});
describe("card layout", () => {
  const cards = () => screen.getByTestId("report-cards");
  // Was status evidence, commits per year and the score. report-layout: the score moved up into the verdict, and the
  // vital signs took its place in this row.
  it("puts status evidence, commits per year and the vital signs side by side in one grid, in that order", () => {
    renderReport(reportFixture({ status: "dead" }));
    const ids = [...cards().querySelectorAll(":scope > [data-section]")].map((el) => el.getAttribute("data-section"));
    expect(ids).toEqual(["signals", "timeline", "vitals"]);
    expect(cards().className).toContain("xl:grid-cols-3");
    // Was md:grid-cols-2, one column on a phone. Plan G: two cards per row on a phone too.
    expect(cards().className).toContain("grid-cols-2");
  });
  it("has the three headings, and no extra heading of level 2", () => {
    renderReport(reportFixture({ status: "dead" }));
    const headings = within(cards()).getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Status evidence", "Commits per year", "Vital signs"]);
  });
  it("moves the timeline of dated facts and the simulator out of the cards, side by side, for a dead project", () => {
    renderReport(reportFixture({ status: "dead" }));
    const tools = screen.getByTestId("report-tools");
    expect(within(tools).getByTestId("death-timeline")).toBeTruthy();
    expect(tools.querySelector('[data-testid="simulator"], [data-testid="simulator-off"]')).not.toBeNull();
    expect(cards().querySelector('[data-testid="death-timeline"]')).toBeNull();
    expect(cards().querySelector('[data-testid="simulator"], [data-testid="simulator-off"]')).toBeNull();
  });
  it("gives the timeline the whole row when there is no simulator", () => {
    renderReport(reportFixture({ status: "alive" }));
    const tools = screen.getByTestId("report-tools");
    expect(tools.querySelector('[data-testid="simulator"], [data-testid="simulator-off"]')).toBeNull();
    // Was the class on a wrapper around the timeline. Plan G: the timeline box carries it.
    expect(screen.getByTestId("death-timeline").className).toContain("xl:col-span-3");
  });
  it("shows the cards in the same order for every status", () => {
    for (const status of ["dead", "alive", "complete"] as const) {
      const { unmount } = renderReport(reportFixture({ status }));
      expect([...cards().children].map((el) => el.getAttribute("data-section"))).toEqual(["signals", "timeline", "vitals"]);
      unmount();
    }
  });
});
describe("card layout: the commit readings", () => {
  it("sit in the commits-per-year card, under the chart", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(section("timeline").querySelector('[data-testid="commit-readings"]')).not.toBeNull();
    expect(screen.getByTestId("death-timeline").querySelector('[data-testid="commit-readings"]')).toBeNull();
  });
});
describe("the verdict hero (report-layout)", () => {
  const hero = () => screen.getByTestId("report-hero");
  it("puts the case file, the score, the cause and the time of death together, and the reasons under them", () => {
    renderReport(reportFixture({ status: "dead" }));
    const verdict = within(hero()).getByTestId("report-verdict");
    expect([...verdict.querySelectorAll(":scope > [data-section]")].map((el) => el.getAttribute("data-section"))).toEqual(["score", "cause"]);
    expect(within(hero()).getByTestId("tombstone")).toBeTruthy();
    expect(within(hero()).getByTestId("status-badge")).toBeTruthy();
    expect(within(hero()).getByTestId("evidence-strength")).toBeTruthy();
    expect(within(hero()).getByTestId("status-reasons").children.length).toBeGreaterThan(0);
  });
  it("shows no cause card, and no gap, when there are no coroner's notes", () => {
    renderReport(vitalsOnlyReportFixture({ status: "dead", statusReasons: ["Dead for a reason."] }, "QUOTA"));
    const verdict = within(hero()).getByTestId("report-verdict");
    expect([...verdict.querySelectorAll(":scope > [data-section]")].map((el) => el.getAttribute("data-section"))).toEqual(["score"]);
    // The time card sits next to the score instead of spanning under a cause card that is not there.
    expect(verdict.lastElementChild?.className).not.toContain("md:col-span-2");
  });
  // Was a native fold under the gauge. Plan G: "See the 7 parts" is the tile's own Show more. It opens the tile across the
  // row, and it joins the one-open-at-a-time group with the Cause of death tile and the Time of death tile.
  it("holds the seven score parts behind See the 7 parts, and shows all of them when the tile opens", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(within(section("score")).queryAllByRole("term")).toHaveLength(0);
    openScoreParts();
    expect(within(section("score")).getAllByRole("term")).toHaveLength(7);
    expect(section("score").getAttribute("data-wide")).toBe("true");
    fireEvent.click(within(section("score")).getByRole("button", { name: "Show less" }));
    expect(section("score").getAttribute("data-wide")).toBeNull();
  });
  it("opens only one of the three hero tiles at a time", () => {
    // jsdom has no layout, so say that the cause text is long enough to be cut. That is what gives the tile its Show more.
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 500 });
    renderReport(reportFixture({ status: "dead" }));
    const time = () => screen.getByTestId("time-of-death");
    openScoreParts();
    expect(section("score").getAttribute("data-wide")).toBe("true");
    openCard(section("cause"));
    expect(section("cause").getAttribute("data-wide")).toBe("true");
    expect(section("score").getAttribute("data-wide")).toBeNull();
    fireEvent.click(within(time()).getByRole("button", { name: /^Show more/ }));
    expect(time().getAttribute("data-wide")).toBe("true");
    expect(section("cause").getAttribute("data-wide")).toBeNull();
    expect(document.querySelectorAll('[data-wide="true"]')).toHaveLength(1);
    Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  });
  it("keeps the time of death explanation in the page, and shows it when the tile opens", () => {
    renderReport(reportFixture({ status: "dead" }));
    const time = screen.getByTestId("time-of-death");
    expect(time.textContent).toContain("This is the date of the last commit in the sample.");
    expect(time.querySelector(".sr-only")?.textContent).toContain("This is the date of the last commit in the sample.");
    fireEvent.click(within(time).getByRole("button", { name: /^Show more/ }));
    expect(time.querySelector(".sr-only")).toBeNull();
  });
  it("gives every status the same hero, with the stamp color of its own verdict", () => {
    for (const status of ["dead", "alive", "complete"] as const) {
      const { unmount } = renderReport(reportFixture({ status }));
      expect(screen.getByTestId("report-hero")).toBeTruthy();
      expect(screen.getByTestId("status-badge").className).toContain(status === "dead" ? "border-rust" : status === "alive" ? "border-tab-ink" : "border-ink");
      unmount();
    }
  });
});
describe("the jump buttons (report-layout)", () => {
  const links = () => within(screen.getByTestId("jump-nav")).getAllByRole("link");
  it("link to places that exist on the page", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(links().length).toBeGreaterThanOrEqual(6);
    for (const a of links()) {
      const id = (a.getAttribute("href") ?? "").slice(1);
      expect(id).not.toBe("");
      expect(document.getElementById(id), `no element with id ${id}`).not.toBeNull();
    }
  });
  it("name the groups in the page order", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(links().map((a) => a.textContent)).toEqual(["Overview", "Health", "The fix", "Community", "Ecosystem", "Recovery plan", "Simulator", "More"]);
  });
  it("leave out the simulator link when there is no simulator, and the fix link when there are no notes", () => {
    renderReport(vitalsOnlyReportFixture({ status: "alive" }, "QUOTA"));
    expect(links().map((a) => a.textContent)).toEqual(["Overview", "Health", "Community", "Ecosystem", "Recovery plan"]);
    // Was a seventh link, More, that pointed at the forks. Plan G: More is the group of alternatives and evidence, which only exists with the coroner's notes.
    for (const a of links()) expect(document.getElementById((a.getAttribute("href") ?? "").slice(1))).not.toBeNull();
  });
  it("are a labelled navigation", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(screen.getByRole("navigation", { name: "Jump to a section" })).toBeTruthy();
  });
});
describe("folded lists (report-layout stage 2)", () => {
  // Was a "Show all (N)" fold under the first four. Plan G: the card shows four one-line rows and a "Show more (N)" button
  // that says how many it holds back. Opening the card shows every signal.
  it("shows the first 4 status signals and holds the rest behind a control that says how many there are", () => {
    const report = reportFixture({ status: "dead" });
    renderReport(report);
    const total = report.vitals.statusEvidence.length;
    expect(total).toBeGreaterThan(4);
    const card = section("signals");
    expect(within(card).getAllByRole("listitem")).toHaveLength(4);
    const more = within(card).getByRole("button", { name: `Show more (${total - 4})` });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    openCard(card);
    expect(within(card).getAllByRole("listitem")).toHaveLength(total);
    expect(within(card).getByRole("button", { name: "Show less" })).toBeTruthy();
  });
  // Was the first 6 and the other 6 under "Show all (12)". Plan G: four boxes and "Show more (8)". The sampling notes stay
  // in view either way, because they say what the numbers cannot show.
  it("shows the first 4 vital signs, holds the other 8 behind Show more (8), and keeps the sampling notes in view", () => {
    renderReport(reportFixture({ status: "dead" }));
    const card = section("vitals");
    expect(within(card).getAllByRole("term")).toHaveLength(4);
    expect(within(card).getByRole("button", { name: "Show more (8)" })).toBeTruthy();
    const notes = screen.getByTestId("sample-notes");
    expect(notes.querySelectorAll("li").length).toBeGreaterThan(0);
    openCard(card);
    expect(within(card).getAllByRole("term")).toHaveLength(12);
    expect(screen.getByTestId("sample-notes")).toBe(notes);
  });
  it("keeps every unknown in the page, folded or not", () => {
    renderReport(reportFixture({ status: "dead", ciStatus: "unknown", commitTrend: "unknown" }));
    openCard(section("vitals"));
    const text = screen.getByTestId("vital-signs").textContent ?? "";
    expect(text).toContain("CI on the default branch");
    expect(text.match(/unknown/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
