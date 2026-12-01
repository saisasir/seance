import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { daysAgo, NOW } from "../../test/fixtures";
import { buildCommunityFixes, type CommunityReport } from "@/lib/communityFixes";
import { COMMUNITY_COPY, ERROR_COPY } from "@/lib/copy";
import { err, ok } from "@/lib/result";
import { CommunityFixes } from "./CommunityFixes";
import { fetchPart } from "./reportParts";
import { communityReportSchema } from "@/lib/communityFixes";

const vitals = {
  owner: "acme",
  repo: "widget",
  status: "dead" as const,
  activeForks: [{ fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(5) }],
  metadata: { defaultBranch: "main" },
};

const report = (overrides: Partial<Parameters<typeof buildCommunityFixes>[1]> = {}): CommunityReport =>
  buildCommunityFixes(
    vitals,
    {
      pulls: [
        {
          number: 12,
          title: "<img src=x onerror=alert(1)> Fix crash",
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
      ...overrides,
    },
    NOW,
  );

const loaderOf = (r: CommunityReport) => vi.fn(async () => ok(r));

describe("CommunityFixes", () => {
  it("shows the recommendation, pull requests and forks with GitHub links", async () => {
    const { container } = render(<CommunityFixes load={loaderOf(report())} />);
    const body = await screen.findByTestId("community-fixes");

    const rec = within(body).getByTestId("community-recommendation");
    expect(rec.getAttribute("data-kind")).toBe("review-pulls");
    expect(rec.textContent).toContain("Based on: PR-12");

    const pr = within(body).getByTestId("community-pulls");
    const prLink = within(pr).getByRole("link");
    expect(prLink.getAttribute("href")).toBe("https://github.com/acme/widget/pull/12");
    expect(prLink.getAttribute("target")).toBe("_blank");
    expect(prLink.getAttribute("rel")).toBe("noopener noreferrer");
    expect(pr.textContent).toContain("Changes 1 source file in src/ (+4, -1 lines).");
    expect(pr.textContent).toContain("Mentions a bug fix in its title or commits.");

    const fork = within(body).getByTestId("community-forks");
    expect(within(fork).getByRole("link").getAttribute("href")).toBe("https://github.com/carol/widget");
    expect(fork.textContent).toContain("Support Node 22");
    expect(fork.textContent).toContain("(1 by people among the 1 read)");

    await expectNoA11yViolations(container);
  });

  it("renders titles from GitHub as plain text, never as HTML", async () => {
    const { container } = render(<CommunityFixes load={loaderOf(report())} />);
    await screen.findByTestId("community-fixes");
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)> Fix crash/)).toBeTruthy();
  });

  it("names the forks and branch it compared", async () => {
    render(<CommunityFixes load={loaderOf(report())} />);
    const checked = await screen.findByTestId("community-checked");
    expect(checked.textContent).toContain("Compared carol/widget against acme/widget on branch main.");
  });

  it("shows unknown for a missing author or date", async () => {
    const r = report();
    const findings = r.findings.map((f) => (f.kind === "pull" ? { ...f, author: null, date: null } : f));
    render(<CommunityFixes load={loaderOf({ ...r, findings })} />);
    const pr = await screen.findByTestId("community-pulls");
    expect(pr.textContent).toContain("Opened byunknown");
    expect(pr.textContent).toContain("Updatedunknown");
  });

  it("does not claim nothing was found when part of the sample went unanswered", async () => {
    render(<CommunityFixes load={loaderOf(report({ pulls: null, pullFiles: [], forks: [] }))} />);
    const rec = await screen.findByTestId("community-recommendation");
    expect(rec.getAttribute("data-kind")).toBe("unknown");
    expect(screen.queryByText(COMMUNITY_COPY.emptyHeading)).toBeNull();
  });

  it("says what was checked when nothing was found", async () => {
    render(<CommunityFixes load={loaderOf(report({ pulls: [], pullFiles: [], forks: [] }))} />);
    expect(await screen.findByText(COMMUNITY_COPY.emptyHeading)).toBeTruthy();
    const checked = screen.getByTestId("community-checked");
    expect(checked.textContent).toContain("Checked the 0 most recently updated open pull requests");
    expect(checked.textContent).toContain("No active fork was compared.");
  });

  it("says pull requests are unknown, with a next step, when GitHub did not answer", async () => {
    render(<CommunityFixes load={loaderOf(report({ pulls: null, pullFiles: [], forks: [{ fullName: "carol/widget", result: { kind: "unavailable" } }] }))} />);
    const checked = await screen.findByTestId("community-checked");
    expect(checked.textContent).toContain(COMMUNITY_COPY.pullsUnknown);
    expect(checked.textContent).toContain("FORK-carol/widget (GitHub did not answer)");
    expect(checked.textContent).toContain(COMMUNITY_COPY.notCheckedNext);
  });

  it("shows a loading message, then an error with a next step and a working retry", async () => {
    const user = userEvent.setup();
    const load = vi
      .fn()
      .mockResolvedValueOnce(err({ code: "GITHUB_RATE_LIMITED" }))
      .mockResolvedValueOnce(ok(report()));
    render(<CommunityFixes load={load} />);
    expect(screen.getByRole("status").textContent).toBe(COMMUNITY_COPY.loading);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_COPY.GITHUB_RATE_LIMITED.headline);
    expect(alert.textContent).toContain(ERROR_COPY.GITHUB_RATE_LIMITED.nextStep);

    await user.click(screen.getByRole("button", { name: COMMUNITY_COPY.retry }));
    expect(await screen.findByTestId("community-fixes")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("says so, and asks nothing, when no loader is given", () => {
    render(<CommunityFixes load={undefined} />);
    expect(screen.getByText(COMMUNITY_COPY.notRequested)).toBeTruthy();
  });
});

describe("fetchPart", () => {
  const call = (res: Response | Error) =>
    fetchPart("community", communityReportSchema, "https://github.com/acme/widget", {
      fetch: async () => {
        if (res instanceof Error) throw res;
        return res;
      },
    });

  it("returns a validated report", async () => {
    const r = await call(Response.json(report()));
    expect(r.ok).toBe(true);
  });

  it("gives INTERNAL_ERROR for an answer that is not a valid report", async () => {
    expect(await call(Response.json({ findings: "lots" }))).toEqual(err({ code: "INTERNAL_ERROR" }));
  });

  it("gives the API error code", async () => {
    expect(await call(Response.json({ error: { code: "REPO_NOT_FOUND", message: "x" } }, { status: 404 }))).toEqual(err({ code: "REPO_NOT_FOUND" }));
  });

  it("gives OFFLINE when the request never got an answer", async () => {
    expect(await call(new TypeError("Failed to fetch"))).toEqual(err({ code: "OFFLINE" }));
  });

  it("gives RATE_LIMITED for a bare 429", async () => {
    expect(await call(new Response("busy", { status: 429 }))).toEqual(err({ code: "RATE_LIMITED" }));
  });
});
