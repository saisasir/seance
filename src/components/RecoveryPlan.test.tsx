import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { daysAgo, NOW, vitalsFixture } from "../../test/fixtures";
import { buildCommunityFixes } from "@/lib/communityFixes";
import { AI_REASON_COPY, ERROR_COPY, PLAN_COPY } from "@/lib/copy";
import { buildCatalogue } from "@/lib/evidence";
import { AI_FAILURE_REASONS } from "@/lib/errors";
import { checkPlan, planReportSchema, SCHEMA_VERSION, type PlanReport, type RawPlan } from "@/lib/recoveryPlan";
import { err, ok } from "@/lib/result";
import { RecoveryPlan } from "./RecoveryPlan";
import { downloadTextFile } from "./downloadFile";
import { fetchPart } from "./reportParts";

vi.mock("./downloadFile", () => ({ downloadTextFile: vi.fn() }));

const catalogue = () =>
  buildCatalogue({
    vitals: { ...vitalsFixture(), archived: true },
    community: buildCommunityFixes(
      { owner: "acme", repo: "widget", status: "dead", activeForks: [], metadata: { defaultBranch: "main" } },
      {
        pulls: [{ number: 12, title: "<script>alert(1)</script> Fix leak", user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) }],
        pullFiles: [{ number: 12, files: [{ filename: "src/a.js", additions: 4, deletions: 1 }] }],
        forks: [],
      },
      NOW,
    ),
    alternatives: [],
  });

const raw = (): RawPlan => ({
  summary: "A small project that can be revived.",
  actions: [
    { title: "Fork it", area: "maintenance", priority: "critical", why: "The repository is archived.", steps: ["Create a fork", "Enable issues"], evidence: ["ARCHIVED"] },
    { title: "Review the open fix", area: "community", priority: "high", why: "A fix is waiting.", steps: ["Read the change"], evidence: ["PR-12"] },
    { title: "Add a license note", area: "maintenance", priority: "low", why: "The license is known.", steps: ["Keep the license file"], evidence: ["LICENSE"] },
  ],
  risks: [{ risk: "Nobody merges pull requests.", evidence: ["BACKLOG"] }],
  unknowns: ["Whether the tests pass is unknown."],
});

const planReport = (removed = 0, lowered = 0): PlanReport => {
  const c = catalogue();
  const checked = checkPlan(raw(), c);
  if (!checked.ok) throw new Error("fixture");
  return planReportSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    owner: "acme",
    repo: "widget",
    fullName: "acme/widget",
    generatedAt: NOW.toISOString(),
    plan: checked.value.plan,
    catalogue: c.entries,
    removed,
    lowered,
    capped: checked.value.capped,
  });
};

const loaderOf = (r: PlanReport) => vi.fn(async () => ok(r));

describe("RecoveryPlan downloads", () => {
  beforeEach(() => vi.mocked(downloadTextFile).mockClear());

  const open = async () => {
    const user = userEvent.setup();
    render(<RecoveryPlan load={loaderOf(planReport())} />);
    await user.click(screen.getByRole("button", { name: PLAN_COPY.button }));
    await screen.findByTestId("recovery-plan");
    return user;
  };

  it("offers no download until a plan exists", () => {
    render(<RecoveryPlan load={loaderOf(planReport())} />);
    expect(screen.queryByRole("button", { name: PLAN_COPY.downloadMd })).toBeNull();
    expect(screen.queryByRole("button", { name: PLAN_COPY.downloadJson })).toBeNull();
  });

  it("downloads RECOVERY_PLAN.md built from the checked plan", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: PLAN_COPY.downloadMd }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("RECOVERY_PLAN.md");
    expect(text).toContain("# Recovery plan for acme/widget");
    expect(text).toContain("- [ ] Create a fork");
    expect(screen.getAllByRole("status").some((s) => s.textContent === PLAN_COPY.downloadStarted)).toBe(true);
  });

  it("downloads the plan as JSON that validates against the report schema", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: PLAN_COPY.downloadJson }));
    const [name, text, mime] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("recovery-plan.json");
    expect(mime).toBe("application/json;charset=utf-8");
    expect(planReportSchema.safeParse(JSON.parse(text)).success).toBe(true);
  });
});

describe("RecoveryPlan", () => {
  it("asks nothing until the user presses the button, and says it costs an AI call", async () => {
    const load = loaderOf(planReport());
    render(<RecoveryPlan load={load} />);
    expect(screen.getByText(PLAN_COPY.cost)).toBeTruthy();
    expect(load).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shows a loading message while it waits", async () => {
    const load = vi.fn(() => new Promise<never>(() => {}));
    render(<RecoveryPlan load={load} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    expect(screen.getByRole("status").textContent).toBe(PLAN_COPY.loading);
  });

  it("shows the summary, actions grouped by priority, risks and unknowns, and passes axe", async () => {
    const { container } = render(<RecoveryPlan load={loaderOf(planReport())} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const body = await screen.findByTestId("recovery-plan");

    expect(within(body).getByTestId("plan-summary").textContent).toBe("A small project that can be revived.");
    const critical = within(body).getByTestId("plan-critical");
    expect(critical.textContent).toContain("Fork it");
    expect(critical.textContent).toContain(PLAN_COPY.priority.critical);
    expect(critical.textContent).toContain(PLAN_COPY.area.maintenance);
    expect(within(critical).getAllByRole("listitem").some((li) => li.textContent?.includes("Create a fork"))).toBe(true);
    expect(within(body).getByTestId("plan-high").textContent).toContain("Review the open fix");
    expect(within(body).getByTestId("plan-low").textContent).toContain("Add a license note");
    expect(within(body).queryByTestId("plan-medium")).toBeNull();
    expect(within(body).getByTestId("plan-risks").textContent).toContain("Nobody merges pull requests.");
    expect(within(body).getByTestId("plan-unknowns").textContent).toContain("Whether the tests pass is unknown.");
    expect(body.textContent).toContain(PLAN_COPY.checkedNote);
    await expectNoA11yViolations(container);
  });

  it("shows each cited ID with the fact it points to, and links only from the catalogue", async () => {
    render(<RecoveryPlan load={loaderOf(planReport())} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const body = await screen.findByTestId("recovery-plan");
    const high = within(body).getByTestId("plan-high");
    expect(high.textContent).toContain("PR-12");
    expect(high.textContent).toContain("Open pull request #12");
    const link = within(high).getByRole("link");
    expect(link.getAttribute("href")).toBe("https://github.com/acme/widget/pull/12");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("target")).toBe("_blank");
    for (const a of body.querySelectorAll("a")) expect(a.getAttribute("href")).toMatch(/^https:\/\/github\.com\//);
  });

  it("renders text from GitHub and the AI as plain text, never as HTML", async () => {
    const { container } = render(<RecoveryPlan load={loaderOf(planReport())} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    await screen.findByTestId("recovery-plan");
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script> Fix leak/)).toBeTruthy();
  });

  it("does not show an evidence ID that is missing from the catalogue", async () => {
    const r = planReport();
    const missing: PlanReport = { ...r, catalogue: r.catalogue.filter((e) => e.id !== "PR-12") };
    render(<RecoveryPlan load={loaderOf(missing)} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const high = await screen.findByTestId("plan-high");
    expect(high.textContent).not.toContain("PR-12");
    expect(within(high).queryByTestId("plan-evidence")).toBeNull();
  });

  it("tells the reader when code discarded or lowered something", async () => {
    render(<RecoveryPlan load={loaderOf(planReport(2, 1))} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const checks = await screen.findByTestId("plan-checks");
    expect(checks.textContent).toContain(PLAN_COPY.removed(2));
    expect(checks.textContent).toContain(PLAN_COPY.lowered(1));
  });

  it("says nothing about checks when nothing was discarded", async () => {
    render(<RecoveryPlan load={loaderOf(planReport(0, 0))} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    await screen.findByTestId("recovery-plan");
    expect(screen.queryByTestId("plan-checks")).toBeNull();
  });

  it("shows an error with what happened and what to do, and a retry that asks again", async () => {
    const user = userEvent.setup();
    const load = vi.fn().mockResolvedValueOnce(err({ code: "RATE_LIMITED" })).mockResolvedValueOnce(ok(planReport()));
    render(<RecoveryPlan load={load} />);
    await user.click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_COPY.RATE_LIMITED.headline);
    expect(alert.textContent).toContain(ERROR_COPY.RATE_LIMITED.nextStep);
    await user.click(screen.getByRole("button", { name: PLAN_COPY.retry }));
    expect(await screen.findByTestId("recovery-plan")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each(AI_FAILURE_REASONS)("explains the AI failure %s with its own next step", async (reason) => {
    render(<RecoveryPlan load={vi.fn(async () => err({ code: "AI_FAILED" as const, aiReason: reason }))} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(AI_REASON_COPY[reason].happened);
    expect(alert.textContent).toContain(AI_REASON_COPY[reason].nextStep);
    // When only the site owner can fix it, asking again cannot help, so no retry button is offered.
    expect(screen.queryByRole("button", { name: PLAN_COPY.retry }) === null).toBe(AI_REASON_COPY[reason].retry === "home");
  });

  it("explains a spent daily budget", async () => {
    render(<RecoveryPlan load={vi.fn(async () => err({ code: "DAILY_LIMIT" as const }))} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_COPY.DAILY_LIMIT.headline);
    expect(alert.textContent).toContain(ERROR_COPY.DAILY_LIMIT.nextStep);
  });

  it("cancels a running request when the section goes away", async () => {
    let signal: AbortSignal | undefined;
    const load = vi.fn((s: AbortSignal) => {
      signal = s;
      return new Promise<never>(() => {});
    });
    const { unmount } = render(<RecoveryPlan load={load} />);
    await userEvent.setup().click(screen.getByRole("button", { name: PLAN_COPY.button }));
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("says so, and asks nothing, when no loader is given", () => {
    render(<RecoveryPlan load={undefined} />);
    expect(screen.getByText(PLAN_COPY.notRequested)).toBeTruthy();
  });
});

describe("fetchPart for the plan", () => {
  const call = (res: Response | Error) =>
    fetchPart("plan", planReportSchema, "https://github.com/acme/widget", {
      fetch: async (url, init) => {
        expect(url).toBe("/api/report/plan");
        expect(JSON.parse(String(init.body))).toEqual({ url: "https://github.com/acme/widget" });
        if (res instanceof Error) throw res;
        return res;
      },
    });

  it("returns a validated plan", async () => {
    expect((await call(Response.json(planReport()))).ok).toBe(true);
  });

  it("keeps the AI failure reason from the API", async () => {
    const body = { error: { code: "AI_FAILED", message: "x", reason: "QUOTA" } };
    expect(await call(Response.json(body, { status: 502 }))).toEqual(err({ code: "AI_FAILED", aiReason: "QUOTA" }));
  });

  it("gives INTERNAL_ERROR for an answer that is not a valid plan", async () => {
    expect(await call(Response.json({ plan: "nope" }))).toEqual(err({ code: "INTERNAL_ERROR" }));
  });

  it("gives OFFLINE when the request never got an answer", async () => {
    expect(await call(new TypeError("Failed to fetch"))).toEqual(err({ code: "OFFLINE" }));
  });
});
