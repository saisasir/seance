import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { daysAgo, NOW } from "../../test/fixtures";
import { alternativesReportSchema, buildAlternativesCompare, type AlternativesReport, type AltRaw, type OriginalFacts } from "@/lib/alternativesCompare";
import { ALTERNATIVES_COPY } from "@/lib/copy";
import { err, ok } from "@/lib/result";
import { AlternativesCompare } from "./AlternativesCompare";
import { fetchPart } from "./reportParts";

// Requirement 5 of .kiro/specs/alternatives-comparison.
const original: OriginalFacts = { pushedAt: daysAgo(900), stars: 5000, archived: false, license: { spdxId: "MIT", name: "MIT License" }, lastReleaseDate: null };
const goodRepo = {
  full_name: "new/thing",
  stargazers_count: 9000,
  forks_count: 300,
  open_issues_count: 40,
  archived: false,
  license: { spdx_id: "MIT", name: "MIT License" },
  language: "TypeScript",
  pushed_at: daysAgo(20),
};
const good: AltRaw = { slug: "new/thing", name: "<b>Thing</b>", repo: goodRepo, release: { kind: "ok", value: { published_at: daysAgo(60), tag_name: "v2.1.0" } } };
const archived: AltRaw = { ...good, slug: "old/thing", name: "Old", repo: { ...goodRepo, archived: true, license: null, stargazers_count: 10 }, release: { kind: "none" } };
const down: AltRaw = { slug: "gone/thing", name: "Gone", repo: null, release: { kind: "unavailable" } };
const reportOf = (alts: AltRaw[], omitted = 0): AlternativesReport => buildAlternativesCompare({ original, alternatives: alts, omitted }, NOW);
const loaderOf = (r: AlternativesReport) => vi.fn(async () => ok(r));
const press = async () => userEvent.click(await screen.findByRole("button", { name: ALTERNATIVES_COPY.button }));

describe("AlternativesCompare", () => {
  it("shows nothing while the card is closed, and says so when no loader was given", () => {
    const { container, rerender } = render(<AlternativesCompare load={loaderOf(reportOf([good]))} show={false} />);
    expect(container.textContent).toBe("");
    rerender(<AlternativesCompare load={undefined} show />);
    expect(container.textContent).toContain(ALTERNATIVES_COPY.notRequested);
  });

  it("loads only when the button is pressed", async () => {
    const load = loaderOf(reportOf([good]));
    render(<AlternativesCompare load={load} show />);
    expect(load).not.toHaveBeenCalled();
    await press();
    await screen.findByTestId("alternatives-rows");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shows the facts, the comparison and both lists, with the exact link and plain-text names", async () => {
    const { container } = render(<AlternativesCompare load={loaderOf(reportOf([good, archived]))} show />);
    await press();
    const rows = await screen.findByTestId("alternatives-rows");
    const first = rows.querySelector<HTMLElement>('[data-alternative="new/thing"]')!;
    expect(within(first).getByRole("link").getAttribute("href")).toBe("https://github.com/new/thing");
    expect(first.textContent).toContain("<b>Thing</b>");
    expect(first.querySelector("b")).toBeNull();
    expect(first.textContent).toContain("v2.1.0");
    expect(first.textContent).toContain("MIT License");
    expect(first.textContent).toContain(ALTERNATIVES_COPY.activity["more-active"]);
    expect(first.textContent).toContain(ALTERNATIVES_COPY.license.same);
    expect(within(within(first).getByTestId("alternative-suits")).getAllByRole("listitem").length).toBeGreaterThan(0);
    const second = rows.querySelector<HTMLElement>('[data-alternative="old/thing"]')!;
    expect(second.textContent).toContain("none found");
    expect(second.textContent).toContain("none detected");
    expect(within(second).getByTestId("alternative-not-suits").querySelector('[data-rule="archived"]')).toBeTruthy();
    expect(within(second).getByTestId("alternative-suits").querySelector('[data-rule="recent-push"]')).toBeNull();
    expect(screen.getByTestId("alternatives-original").textContent).toContain("5,000 stars");
    expect(container.textContent).toContain(ALTERNATIVES_COPY.method);
    await expectNoA11yViolations(container);
  });

  it("shows unknown, not a guess, for values GitHub did not give", async () => {
    const sparse: AltRaw = { ...good, repo: { ...goodRepo, pushed_at: null, language: null }, release: { kind: "unavailable" } };
    render(<AlternativesCompare load={loaderOf(reportOf([sparse]))} show />);
    await press();
    const row = (await screen.findByTestId("alternatives-rows")).querySelector<HTMLElement>("[data-alternative]")!;
    const dd = (label: string) => within(row).getByText(label).nextElementSibling?.textContent;
    expect(dd("Last push")).toBe("unknown");
    expect(dd("Latest release")).toBe("unknown");
    expect(dd("Language")).toBe("unknown");
    expect(dd("Activity vs original")).toBe("unknown");
    expect(screen.getByText(ALTERNATIVES_COPY.incomplete)).toBeTruthy();
  });

  it("shows unavailable with a next step when GitHub did not answer for an alternative", async () => {
    const { container } = render(<AlternativesCompare load={loaderOf(reportOf([down]))} show />);
    await press();
    const row = (await screen.findByTestId("alternatives-rows")).querySelector<HTMLElement>('[data-alternative="gone/thing"]')!;
    expect(row.textContent).toContain("unavailable");
    expect(row.textContent).toMatch(/reload in a few minutes/i);
    expect(within(row).getByRole("link").getAttribute("href")).toBe("https://github.com/gone/thing");
    await expectNoA11yViolations(container);
  });

  it("says how many alternatives were left out", async () => {
    render(<AlternativesCompare load={loaderOf(reportOf([good], 2))} show />);
    await press();
    expect(await screen.findByText(ALTERNATIVES_COPY.omitted(2))).toBeTruthy();
  });

  it("says plainly that the report is not ready, without a retry loop", async () => {
    render(<AlternativesCompare load={loaderOf({ state: "not-ready" })} show />);
    await press();
    const msg = await screen.findByTestId("alternatives-not-ready");
    expect(msg.textContent).toBe(ALTERNATIVES_COPY.notReady);
  });

  it("shows an error with a retry that asks again", async () => {
    const load = vi.fn().mockResolvedValueOnce(err({ code: "OFFLINE" })).mockResolvedValueOnce(ok(reportOf([good])));
    const { container } = render(<AlternativesCompare load={load} show />);
    await press();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Check your internet connection, then try again.");
    await expectNoA11yViolations(container);
    await userEvent.click(within(alert).getByRole("button", { name: ALTERNATIVES_COPY.retry }));
    await screen.findByTestId("alternatives-rows");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps its answer when the card closes and opens again", async () => {
    const load = loaderOf(reportOf([good]));
    const { rerender } = render(<AlternativesCompare load={load} show />);
    await press();
    await screen.findByTestId("alternatives-rows");
    rerender(<AlternativesCompare load={load} show={false} />);
    rerender(<AlternativesCompare load={load} show />);
    await waitFor(() => expect(screen.getByTestId("alternatives-rows")).toBeTruthy());
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("the alternatives loader", () => {
  it("posts the URL to /api/report/alternatives and validates the answer", async () => {
    const body = reportOf([good]);
    const fetch = vi.fn(async (_input: string, _init: RequestInit) => Response.json(body));
    const res = await fetchPart("alternatives", alternativesReportSchema, "https://github.com/acme/widget", { fetch });
    expect(res.ok).toBe(true);
    expect(fetch.mock.calls[0]?.[0]).toBe("/api/report/alternatives");
    const bad = await fetchPart("alternatives", alternativesReportSchema, "https://github.com/acme/widget", { fetch: async () => Response.json({ state: "nope" }) });
    expect(bad).toEqual({ ok: false, error: { code: "INTERNAL_ERROR" } });
  });
});
