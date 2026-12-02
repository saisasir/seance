import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { daysAgo, NOW } from "../../test/fixtures";
import { buildCommunityFixes, type CommunityRaw, type CommunityReport } from "@/lib/communityFixes";
import { COMMUNITY_COPY } from "@/lib/copy";
import { ok } from "@/lib/result";
import { CommunityFixes } from "./CommunityFixes";

// Requirement 3 of .kiro/specs/community-maintained.

const vitals = {
  owner: "acme",
  repo: "widget",
  status: "dead" as const,
  activeForks: [{ fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(5) }],
  metadata: { defaultBranch: "main" },
};
const commit = (n: number) => ({
  sha: `abc${n}0000`,
  author: { login: "carol", type: "User" },
  commit: { message: `Change ${n}`, author: { name: "carol", date: daysAgo(6) } },
});
const forkResult: CommunityRaw["forks"][number]["result"] = {
  kind: "ok",
  compare: {
    status: "ahead",
    ahead_by: 3,
    behind_by: 7,
    total_commits: 3,
    commits: [commit(1), commit(2), commit(3)],
    files: [{ filename: "src/a.ts", additions: 4, deletions: 1 }],
  },
};
const reportOf = (result: CommunityRaw["forks"][number]["result"]): CommunityReport =>
  buildCommunityFixes(vitals, { pulls: [], pullFiles: [], forks: [{ fullName: "carol/widget", result }] }, NOW);
const show = (r: CommunityReport) => render(<CommunityFixes load={vi.fn(async () => ok(r))} />);

describe("community-maintained fork block", () => {
  it("shows the exact fork link, ahead and behind counts and the last push", async () => {
    const { container } = show(reportOf(forkResult));
    const block = await screen.findByTestId("community-maintained");
    expect(block.getAttribute("data-count")).toBe("1");
    expect(within(block).getByRole("heading", { name: COMMUNITY_COPY.maintainedHeading })).toBeTruthy();
    const link = within(block).getByRole("link");
    expect(link.getAttribute("href")).toBe("https://github.com/carol/widget");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(block.textContent).toContain("3 (3 by people)");
    expect(block.textContent).toContain("Commits behind");
    expect(block.textContent).toContain("7");
    expect(block.textContent).toContain("FORK-carol/widget");
    expect(block.textContent).not.toMatch(/successor|official|continuation/i);
    await expectNoA11yViolations(container);
  });

  it("says behind is unknown when GitHub left it out", async () => {
    const { behind_by: _behind, ...compare } = forkResult.kind === "ok" ? forkResult.compare : (undefined as never);
    show(reportOf({ kind: "ok", compare }));
    const block = await screen.findByTestId("community-maintained");
    expect(within(block).getByText("unknown")).toBeTruthy();
  });

  it("says plainly that none was found when the section is complete", async () => {
    const { container } = show(reportOf({ kind: "ok", compare: { status: "identical", ahead_by: 0, total_commits: 0, commits: [], files: [] } }));
    const block = await screen.findByTestId("community-maintained");
    expect(block.getAttribute("data-count")).toBe("0");
    expect(block.textContent).toContain("No community-maintained fork with real code changes was found.");
    await expectNoA11yViolations(container);
  });

  it("says unknown, not none, when GitHub did not answer for a fork", async () => {
    show(reportOf({ kind: "unavailable" }));
    const block = await screen.findByTestId("community-maintained");
    expect(block.textContent).not.toContain("No community-maintained fork with real code changes was found.");
    expect(block.textContent).toContain(COMMUNITY_COPY.maintainedUnknown);
  });
});

describe("community-maintained fork block: how many forks were looked at", () => {
  it("says how many forks were compared and that only the 5 most recently pushed are looked at", async () => {
    show(reportOf(forkResult));
    const note = await screen.findByTestId("community-maintained-compared");
    expect(note.textContent).toContain(COMMUNITY_COPY.maintainedCompared(1));
    expect(note.textContent).toContain("Only the 5 most recently pushed forks are looked at.");
  });
  it("says 0 forks were compared when none could be, and does not call that none found", async () => {
    show(reportOf({ kind: "unavailable" } as never));
    const note = await screen.findByTestId("community-maintained-compared");
    expect(note.textContent).toContain(COMMUNITY_COPY.maintainedCompared(0));
  });
});