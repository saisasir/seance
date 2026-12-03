import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, mockReducedMotion, openCard } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { GHOST_LINES, SECTION_IDS } from "@/lib/copy";
import { DeathCertificate } from "./DeathCertificate";

// "Status evidence" is new in signal-depth.
// Was Cause of death, Vital signs, Status evidence, Commits per year, Revival Score. report-layout: the verdict comes
// first, then the three health cards. Plan G: ecosystem and the plan come before the wide community card.
const EXPECTED_HEADINGS = [
  "Revival Score",
  "Cause of death",
  "Status evidence",
  "Commits per year",
  "Vital signs",
  "What it was meant to do",
  "What broke it",
  "Resurrection steps",
  "Living forks",
  "Ecosystem record",
  "Recovery plan",
  "Community fixes waiting",
  "Code study",
  "Modern alternatives",
  "Evidence",
];

/** These tests cover the dead layout. Status-specific layouts are in DeathCertificate.status.test.tsx. */
const DEAD = { status: "dead" as const, statusReasons: ["GitHub marks the repository as archived, so it is read-only."] };

function renderReport(vitals: Parameters<typeof reportFixture>[0] = {}, autopsy: Parameters<typeof reportFixture>[1] = {}) {
  mockReducedMotion(true); // Show the typed text at once.
  return render(<DeathCertificate report={reportFixture({ ...DEAD, ...vitals }, autopsy)} />);
}

const section = (id: string) => {
  const el = document.querySelector<HTMLElement>(`[data-section="${id}"]`);
  if (!el) throw new Error(`missing section ${id}`);
  return el;
};

describe("DeathCertificate", () => {
  it("shows the sections in the required order", () => {
    renderReport();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("acme/widget");
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(EXPECTED_HEADINGS);
    expect([...document.querySelectorAll("[data-section]")].map((s) => s.getAttribute("data-section"))).toEqual([...SECTION_IDS]);
  });

  it("labels each section by its heading", () => {
    renderReport();
    for (const title of EXPECTED_HEADINGS) {
      expect(screen.getByRole("region", { name: title })).toBeTruthy();
    }
  });

  it("moves focus to the title when it appears", () => {
    renderReport();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("shows the header: repo, tombstone years, time of death, and a confidence badge with words", () => {
    renderReport();
    const header = section("header");
    const title = within(header).getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Death Certificateacme/widget");
    expect(header.textContent).toContain("2015 – 2026");
    expect(header.textContent).toContain("Time of death");
    expect(header.textContent).toContain("June 5, 2026");
    expect(header.textContent).toContain("This is the date of the last commit in the sample.");
    expect(within(header).getByText("Confidence: medium")).toBeTruthy();
    // signal-depth: code's own rating of the evidence sits next to the analyst's confidence.
    expect(within(header).getByTestId("evidence-strength").textContent).toMatch(/^Evidence: (high|medium|low)$/);
  });

  it("shows Unknown instead of a date the analyst could not give", () => {
    renderReport({}, { timeOfDeath: { date: "unknown", reason: "No commit dates were available." } });
    expect(section("header").textContent).toContain("Unknown");
    expect(section("header").textContent).not.toContain("Invalid");
  });

  // Was all twelve vital signs in view. Plan G: four boxes, and "Show more" opens all twelve across the row.
  it("lists the vital signs", () => {
    renderReport();
    const vitals = section("vitals");
    openCard(vitals);
    const rows = Object.fromEntries(
      within(vitals)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    // The last six rows are new in signal-depth.
    expect(rows).toEqual({
      "Last human commit": "June 5, 2026",
      "Years since last human commit": "Less than 1 year (10 days)",
      "Unanswered issues": "25%",
      Archived: "No",
      License: "MIT License",
      "Open backlog": "6 issues, 1 pull request",
      "Last release": "None published",
      "Last merged pull request": "None among recently closed",
      "People committing in the last year": "1",
      "Commit trend": "Growing",
      "Closed issues": "unknown",
      "CI on the default branch": "unknown",
    });
  });

  it("says unknown, not none, for a signal GitHub did not answer", () => {
    renderReport({ unavailableSignals: ["release", "ci"] });
    const vitals = section("vitals");
    openCard(vitals);
    const rows = Object.fromEntries(
      within(vitals)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(rows["Last release"]).toBe("unknown (GitHub did not answer)");
    expect(rows["CI on the default branch"]).toBe("unknown (GitHub did not answer)");
    expect(vitals.textContent).toContain("GitHub did not answer for releases and CI, so those signals are unknown.");
  });

  it("says unknown, never a guess, when data is missing", () => {
    renderReport({
      lastRealCommitDate: null,
      daysSinceLastRealCommit: null,
      percentUnansweredIssues: null,
      archived: true,
      metadata: { ...reportFixture().vitals.metadata, license: null },
      samples: { commits: 0, commitLimitReached: false, botCommits: 0, issues: 0, forks: 0, closedPullRequests: 0 },
      distinctContributors12m: null,
      commitTrend: "unknown",
      issueCloseRate: null,
    });
    const vitals = section("vitals");
    openCard(vitals);
    const values = within(vitals).getAllByRole("definition").map((d) => d.textContent);
    // The last six values are new in signal-depth. Was last human commit, years since, unanswered issues, archived,
    // license, backlog first. Plan G: the four numbers in the mockup come first (unanswered, closed, backlog, people).
    expect(values).toEqual([
      "unknown",
      "unknown",
      "6 issues, 1 pull request",
      "unknown",
      "unknown",
      "unknown",
      "Yes",
      "None detected",
      "None published",
      "None among recently closed",
      "unknown",
      "unknown",
    ]);
    expect(vitals.textContent).toContain("Based on the last 0 commits and 0 issues.");
    expect(vitals.textContent).toContain("No issues were sampled");
    expect(section("header").textContent).toContain("2015 – unknown");
  });

  it("explains the samples behind the vital signs", () => {
    renderReport({ samples: { commits: 100, commitLimitReached: true, botCommits: 12, issues: 26, forks: 5, closedPullRequests: 0 } });
    const notes = within(section("vitals")).getAllByRole("listitem").map((li) => li.textContent);
    expect(notes).toEqual([
      "Based on the last 100 commits and 26 issues.",
      "12 bot commits ignored, so dates and counts reflect human work only.",
      "100 commits is GitHub's limit for one request, so older years may be undercounted.",
    ]);
  });

  it("shows the Revival Score gauge as text with its label", () => {
    renderReport();
    // Was 75. signal-depth's seven-part score gives the fixture 72.
    expect(within(section("score")).getByTestId("gauge-value").textContent).toBe("72");
    expect(within(section("score")).getByTestId("gauge-label").textContent).toBe("Easy to revive");
  });

  it("shows the timeline from commitsPerYear", () => {
    renderReport();
    expect(within(section("timeline")).getAllByRole("row")).toHaveLength(6);
  });

  it("shows the autopsy text sections", () => {
    renderReport();
    expect(section("cause").textContent).toContain("Development slowed after 2025.");
    expect(section("purpose").textContent).toContain("It helps developers build small widgets.");
    expect(within(section("broke")).getAllByRole("listitem")).toHaveLength(2);
    // Was all three steps in view. Plan G: the first two, and "Show more" opens the rest.
    openCard(section("steps"));
    expect(within(section("steps")).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Update the dependencies",
      "Triage the open issues",
      "Add a CI workflow",
    ]);
  });

  it("offers the RESURRECT.md download inside the steps section, and the share link in the header", () => {
    renderReport();
    expect(within(section("steps")).getByRole("button", { name: "Download RESURRECT.md" })).toBeTruthy();
    expect(within(section("header")).getByRole("button", { name: "Copy share link" })).toBeTruthy();
  });

  it("lists living forks as GitHub links", () => {
    renderReport();
    const link = within(section("forks")).getByRole("link", { name: /alice\/widget/ });
    expect(link.getAttribute("href")).toBe("https://github.com/alice/widget");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(section("forks")).queryByText(/bob\/widget/)).toBeNull();
  });

  it("says so when no fork is alive", () => {
    renderReport({ activeForks: [], activeForkCount: 0 });
    expect(within(section("forks")).queryAllByRole("link")).toHaveLength(0);
    expect(section("forks").textContent).toContain("No fork pushed in the last year");
  });

  it("says no verified alternatives were found when there are none", () => {
    renderReport();
    expect(section("alternatives").textContent).toContain("No verified alternatives found.");
    expect(section("alternatives").textContent).toContain("general knowledge");
  });

  it("lists verified alternatives with their one-liners and GitHub links", () => {
    renderReport(
      {},
      { modernAlternatives: [{ name: "VS Code", oneLiner: "A popular extensible editor.", verified: true, url: "https://github.com/microsoft/vscode" }] },
    );
    const link = within(section("alternatives")).getByRole("link", { name: /VS Code/ });
    expect(link.getAttribute("href")).toBe("https://github.com/microsoft/vscode");
    expect(section("alternatives").textContent).toContain("A popular extensible editor.");
    expect(section("alternatives").textContent).toContain("verified");
    expect(section("alternatives").textContent).not.toContain("No verified alternatives found.");
  });

  it("lists every evidence string and links to the repository", () => {
    renderReport();
    const evidence = section("evidence");
    expect(within(evidence).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "lastCommitDate 2026-06-05",
      "percentUnansweredIssues 25",
    ]);
    expect(within(evidence).getByRole("link", { name: /acme\/widget on GitHub/ }).getAttribute("href")).toBe(
      "https://github.com/acme/widget",
    );
  });

  it("shows one ghost line per section, each from the static list", () => {
    renderReport();
    const ghosts = [...document.querySelectorAll("[data-ghost]")];
    // Was 11. signal-depth added the status evidence section, community-fixes the community section, and
    // recovery-architect the plan section (14), and ecosystem-record the ecosystem section (now 15).
    // Was 15. Plan G: the score and cause tiles in the hero have no ghost guide (the case file carries the header line).
    // code-study added the code section, so there are 14 ghost lines.
    expect(ghosts).toHaveLength(14);
    expect(ghosts.map((g) => g.getAttribute("data-ghost"))).not.toContain("score");
    expect(ghosts.map((g) => g.getAttribute("data-ghost"))).not.toContain("cause");
    for (const ghost of ghosts) {
      const id = ghost.getAttribute("data-ghost") as keyof typeof GHOST_LINES;
      expect(ghost.textContent).toBe(`Ghost guide says: ${GHOST_LINES[id]}`);
      expect(ghost.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("only links to https://github.com", () => {
    renderReport();
    // The jump buttons link to places on this page. Every other link goes to GitHub.
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "").filter((href) => !href.startsWith("#"));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(href).toMatch(/^https:\/\/github\.com\//);
  });

  it("renders text from the model as text, not as markup", () => {
    const hostile = '<img src=x onerror="alert(1)"> <script>alert(1)</script>';
    const { container } = renderReport({}, { whatItWasMeantToDo: hostile, evidence: [hostile] });
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(section("purpose").textContent).toContain(hostile);
  });

  it("has no automated accessibility violations", async () => {
    const { container } = renderReport();
    await expectNoA11yViolations(container);
  });
});
