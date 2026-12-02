import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { mockScreen, openCard } from "../../test/dom";
import { daysAgo, NOW } from "../../test/fixtures";
import { buildCommunityFixes, type CommunityReport } from "@/lib/communityFixes";
import { COMMUNITY_COPY } from "@/lib/copy";
import { ok } from "@/lib/result";
import { CommunityFixes } from "./CommunityFixes";
import { Section } from "./Section";

// Plan G (.kiro/specs/report-layout): the Community card shows the recommendation. "Show more" opens the card across the
// row and puts the recommendation, the pull requests and the forks side by side in three columns.
// Was one tall column of everything.
const vitals = {
  owner: "acme",
  repo: "widget",
  status: "dead" as const,
  activeForks: [{ fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(5) }],
  metadata: { defaultBranch: "main" },
};
const fullReport = (): CommunityReport =>
  buildCommunityFixes(
    vitals,
    {
      pulls: [
        {
          number: 12,
          title: "Fix crash",
          user: { login: "eve", type: "User" },
          draft: false,
          created_at: daysAgo(90),
          updated_at: daysAgo(9),
        },
      ],
      pullFiles: [{ number: 12, files: [{ filename: "src/a.js", additions: 4, deletions: 1 }] }],
      forks: [
        {
          fullName: "carol/widget",
          result: {
            kind: "ok",
            compare: {
              status: "ahead",
              ahead_by: 1,
              total_commits: 1,
              commits: [{ sha: "abc1234", author: { login: "carol", type: "User" }, commit: { message: "Support Node 22", author: { name: "carol", date: daysAgo(6) } } }],
              files: [{ filename: "package.json", additions: 2, deletions: 2 }],
            },
          },
        },
      ],
    },
    NOW,
  );
const renderCard = (report: CommunityReport) => {
  mockScreen({ phone: false });
  render(
    <Section id="community" own compact title={COMMUNITY_COPY.title}>
      <CommunityFixes load={vi.fn(async () => ok(report))} />
    </Section>,
  );
};
const card = () => document.querySelector<HTMLElement>('[data-section="community"]')!;

describe("the Community card", () => {
  it("shows the recommendation first, and says how many more boxes it holds back", async () => {
    renderCard(fullReport());
    const body = await screen.findByTestId("community-fixes");
    expect(within(body).getByTestId("community-recommendation")).toBeTruthy();
    expect(within(body).queryByTestId("community-pulls")).toBeNull();
    expect(within(body).queryByTestId("community-forks")).toBeNull();
    expect(await within(card()).findByRole("button", { name: "Show more (2)" })).toBeTruthy();
  });
  it("opens to three boxes side by side: the recommendation, the pull requests and the forks", async () => {
    renderCard(fullReport());
    const body = await screen.findByTestId("community-fixes");
    await within(card()).findByRole("button", { name: /^Show more/ });
    openCard(card());
    expect(body.className).toContain("lg:grid-cols-3");
    expect(card().getAttribute("data-wide")).toBe("true");
    expect(card().className).toContain("md:col-span-full");
    const boxes = [...body.children].filter((el) => el.querySelector("h3, [data-testid=community-recommendation]") || el.hasAttribute("data-testid"));
    const headings = within(body)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(["Unmerged pull requests", "Forks with code changes"]);
    expect(within(body).getByTestId("community-pulls")).toBeTruthy();
    expect(within(body).getByTestId("community-forks")).toBeTruthy();
    expect(boxes.length).toBeGreaterThanOrEqual(3);
  });
  it("puts each list inside its own box, with its heading inside the box", async () => {
    renderCard(fullReport());
    await screen.findByTestId("community-fixes");
    await within(card()).findByRole("button", { name: /^Show more/ });
    openCard(card());
    for (const testId of ["community-pulls", "community-forks"]) {
      const box = screen.getByTestId(testId).parentElement!;
      expect(within(box).getByRole("heading", { level: 3 })).toBeTruthy();
      expect(box.className).toContain("rounded-xl");
    }
  });
  it("goes back to the recommendation alone with Show less", async () => {
    renderCard(fullReport());
    await screen.findByTestId("community-fixes");
    await within(card()).findByRole("button", { name: /^Show more/ });
    openCard(card());
    fireEvent.click(within(card()).getByRole("button", { name: "Show less" }));
    expect(card().getAttribute("data-wide")).toBeNull();
    expect(screen.queryByTestId("community-pulls")).toBeNull();
  });
  it("offers no Show more when there is nothing beside the recommendation", async () => {
    renderCard(buildCommunityFixes({ ...vitals, activeForks: [] }, { pulls: [], pullFiles: [], forks: [] }, NOW));
    await screen.findByTestId("community-fixes");
    expect(within(card()).queryByRole("button", { name: /^Show more/ })).toBeNull();
  });
});
