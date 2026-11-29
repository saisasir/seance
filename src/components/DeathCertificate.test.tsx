import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, mockReducedMotion } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { GHOST_LINES, SECTION_IDS } from "@/lib/copy";
import { DeathCertificate } from "./DeathCertificate";

const EXPECTED_HEADINGS = [
  "Cause of death",
  "Vital signs",
  "Commits per year",
  "Revival Score",
  "What it was meant to do",
  "What broke it",
  "Resurrection steps",
  "Living forks",
  "Modern alternatives",
  "Evidence",
];

function renderReport(...args: Parameters<typeof reportFixture>) {
  mockReducedMotion(true); // Show the typed text at once.
  return render(<DeathCertificate report={reportFixture(...args)} />);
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
  });

  it("shows Unknown instead of a date the analyst could not give", () => {
    renderReport({}, { timeOfDeath: { date: "unknown", reason: "No commit dates were available." } });
    expect(section("header").textContent).toContain("Unknown");
    expect(section("header").textContent).not.toContain("Invalid");
  });

  it("lists the five vital signs", () => {
    renderReport();
    const vitals = section("vitals");
    const rows = Object.fromEntries(
      within(vitals)
        .getAllByRole("term")
        .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]),
    );
    expect(rows).toEqual({
      "Last commit": "June 5, 2026",
      "Years since last commit": "Less than 1 year (10 days)",
      "Unanswered issues": "25%",
      Archived: "No",
      License: "MIT License",
    });
  });

  it("says unknown, never a guess, when data is missing", () => {
    renderReport({
      lastCommitDate: null,
      daysSinceLastCommit: null,
      percentUnansweredIssues: null,
      archived: true,
      metadata: { ...reportFixture().vitals.metadata, license: null },
      samples: { commits: 0, commitLimitReached: false, issues: 0, forks: 0 },
    });
    const vitals = section("vitals");
    const values = within(vitals).getAllByRole("definition").map((d) => d.textContent);
    expect(values).toEqual(["unknown", "unknown", "unknown", "Yes", "None detected"]);
    expect(vitals.textContent).toContain("GitHub returned no commits.");
    expect(vitals.textContent).toContain("No issues were sampled");
    expect(section("header").textContent).toContain("2015 – unknown");
  });

  it("explains the samples behind the vital signs", () => {
    renderReport({ samples: { commits: 100, commitLimitReached: true, issues: 26, forks: 5 } });
    const text = section("vitals").textContent ?? "";
    expect(text).toContain("latest 100 commits (GitHub's limit for one request)");
    expect(text).toContain("26 most recent issues");
  });

  it("shows the Revival Score gauge as text with its label", () => {
    renderReport();
    expect(within(section("score")).getByTestId("gauge-value").textContent).toBe("85");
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

  it("handles no modern alternatives, and flags suggestions as unverified", () => {
    renderReport();
    expect(section("alternatives").textContent).toContain("suggested no alternatives");
    expect(section("alternatives").textContent).toContain("general knowledge, not from the repository data");
  });

  it("lists alternatives with their one-liners", () => {
    renderReport({}, { modernAlternatives: [{ name: "VS Code", oneLiner: "A popular extensible editor." }] });
    expect(within(section("alternatives")).getByText("VS Code")).toBeTruthy();
    expect(section("alternatives").textContent).toContain("A popular extensible editor.");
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
    expect(ghosts).toHaveLength(11);
    for (const ghost of ghosts) {
      const id = ghost.getAttribute("data-ghost") as keyof typeof GHOST_LINES;
      expect(ghost.textContent).toBe(`Ghost guide says: ${GHOST_LINES[id]}`);
      expect(ghost.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("only links to https://github.com", () => {
    renderReport();
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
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
