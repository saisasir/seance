import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { NOW, NOT_FOUND, ok, publishedDaysAgo, rawPackage, rawRecord, UNAVAILABLE } from "../../test/ecosystemFixtures";
import { ECOSYSTEM_COPY, ERROR_COPY } from "@/lib/copy";
import { buildEcosystemRecord, type EcosystemRaw, type EcosystemReport } from "@/lib/ecosystem";
import { err, ok as good } from "@/lib/result";
import { EcosystemRecord } from "./EcosystemRecord";
// .kiro/specs/ecosystem-record, Requirement 4.5 and 4.6.
const repo = { owner: "acme", repo: "widget" };
const record = (overrides: Partial<EcosystemRaw> = {}): EcosystemReport => buildEcosystemRecord(repo, rawRecord(overrides), NOW);
const loaderOf = (r: EcosystemReport) => vi.fn(async () => good(r));
describe("EcosystemRecord", () => {
  it("shows the Scorecard and a package with its registry link, version, licence and downloads", async () => {
    const { container } = render(<EcosystemRecord load={loaderOf(record())} />);
    const body = await screen.findByTestId("ecosystem-record");
    expect(within(body).getByTestId("ecosystem-scorecard").textContent).toContain("7.2 of 10");
    const pkg = within(body).getByTestId("ecosystem-packages");
    const link = within(pkg).getByRole("link");
    expect(link.getAttribute("href")).toBe("https://www.npmjs.com/package/widget");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(pkg.textContent).toContain("1.2.0");
    expect(pkg.textContent).toContain("MIT");
    expect(pkg.textContent).toContain("5,000");
    expect(within(pkg).getByTestId("ecosystem-level").getAttribute("data-level")).toBe("none-found");
    await expectNoA11yViolations(container);
  });
  it("shows concerns with an advisory link to OSV", async () => {
    const r = record({
      packages: [
        rawPackage({
          version: ok({ publishedAt: publishedDaysAgo(10), licenses: ["MIT"], advisoryKeys: [{ id: "GHSA-aaaa-bbbb-cccc" }] }),
          advisories: [{ id: "GHSA-aaaa-bbbb-cccc", detail: ok({ title: "Prototype pollution", cvss3Score: 7.5 }) }],
        }),
      ],
    });
    render(<EcosystemRecord load={loaderOf(r)} />);
    const pkg = await screen.findByTestId("ecosystem-packages");
    expect(within(pkg).getByTestId("ecosystem-level").getAttribute("data-level")).toBe("concerns");
    const links = within(pkg).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toContain("https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc");
    expect(pkg.textContent).toContain("Prototype pollution");
    expect(pkg.textContent).toContain("severity 7.5 of 10");
  });
  it("renders text from registries as plain text, never as HTML", async () => {
    const r = record({
      packages: [
        rawPackage({
          version: ok({ isDeprecated: true, deprecatedReason: "<img src=x onerror=alert(1)> use other", licenses: ["MIT"] }),
        }),
      ],
    });
    const { container } = render(<EcosystemRecord load={loaderOf(r)} />);
    await screen.findByTestId("ecosystem-record");
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)> use other/)).toBeTruthy();
  });
  it("says unknown for every value a failed request left out, and does not say no concerns", async () => {
    const r = record({ packages: [rawPackage({ version: UNAVAILABLE, downloads: UNAVAILABLE })] });
    render(<EcosystemRecord load={loaderOf(r)} />);
    const pkg = await screen.findByTestId("ecosystem-packages");
    expect(within(pkg).getByTestId("ecosystem-level").getAttribute("data-level")).toBe("unknown");
    expect(pkg.textContent).toContain("Known advisoriesunknown");
    expect(pkg.textContent).toContain("Weekly downloadsunknown");
    expect(pkg.textContent).toContain("Licenceunknown");
    expect(screen.getByTestId("ecosystem-incomplete").textContent).toBe(ECOSYSTEM_COPY.incomplete);
  });
  it("says why PyPI downloads are unknown", async () => {
    const r = record({ packages: [rawPackage({ ref: { system: "PYPI", name: "widget" }, downloads: null })] });
    render(<EcosystemRecord load={loaderOf(r)} />);
    const pkg = await screen.findByTestId("ecosystem-packages");
    expect(pkg.textContent).toContain("unknown (no free source for this registry)");
  });
  it("says deps.dev maps no package, without claiming none exists", async () => {
    render(<EcosystemRecord load={loaderOf(record({ mapped: NOT_FOUND, packages: [] }))} />);
    const text = await screen.findByTestId("ecosystem-no-packages");
    expect(text.textContent).toBe(ECOSYSTEM_COPY.noPackages);
    expect(screen.queryByTestId("ecosystem-packages")).toBeNull();
  });
  it("says no package is mapped when deps.dev answered with an empty list", async () => {
    render(<EcosystemRecord load={loaderOf(record({ mapped: ok({ total: 0 }), packages: [] }))} />);
    expect((await screen.findByTestId("ecosystem-no-packages")).textContent).toBe(ECOSYSTEM_COPY.noPackages);
    expect(screen.queryByTestId("ecosystem-packages-unknown")).toBeNull();
  });
  it("says the package list is unknown, with a next step, when deps.dev did not answer", async () => {
    render(<EcosystemRecord load={loaderOf(record({ mapped: UNAVAILABLE, packages: [] }))} />);
    expect((await screen.findByTestId("ecosystem-packages-unknown")).textContent).toBe(ECOSYSTEM_COPY.packagesUnknown);
    expect(ECOSYSTEM_COPY.packagesUnknown).toContain("Reload");
  });
  it("says there is no Scorecard, or that it is unknown, and shows no number", async () => {
    const { unmount } = render(<EcosystemRecord load={loaderOf(record({ project: NOT_FOUND }))} />);
    expect((await screen.findByTestId("ecosystem-scorecard")).textContent).toContain(ECOSYSTEM_COPY.scorecardNone);
    unmount();
    render(<EcosystemRecord load={loaderOf(record({ project: UNAVAILABLE }))} />);
    const card = await screen.findByTestId("ecosystem-scorecard");
    expect(card.textContent).toContain(ECOSYSTEM_COPY.scorecardUnknown);
    expect(card.textContent).not.toMatch(/of 10/);
  });
  it("shows an unscored Scorecard check as unknown, never as 0", async () => {
    render(<EcosystemRecord load={loaderOf(record())} />);
    const card = await screen.findByTestId("ecosystem-scorecard");
    expect(card.textContent).toContain("Code-Review: unknown");
    expect(card.textContent).toContain("Maintained: 10 of 10");
  });
  it("says how many mapped packages are not listed", async () => {
    render(<EcosystemRecord load={loaderOf(record({ mapped: ok({ total: 7 }) }))} />);
    const checked = await screen.findByTestId("ecosystem-checked");
    expect(checked.textContent).toContain(ECOSYSTEM_COPY.moreMapped(1, 7));
  });
  it("shows a loading message, then an error with a next step and a working retry", async () => {
    const user = userEvent.setup();
    const load = vi
      .fn()
      .mockResolvedValueOnce(err({ code: "RATE_LIMITED" }))
      .mockResolvedValueOnce(good(record()));
    render(<EcosystemRecord load={load} />);
    expect(screen.getByRole("status").textContent).toBe(ECOSYSTEM_COPY.loading);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_COPY.RATE_LIMITED.headline);
    expect(alert.textContent).toContain(ERROR_COPY.RATE_LIMITED.nextStep);
    await user.click(screen.getByRole("button", { name: ECOSYSTEM_COPY.retry }));
    expect(await screen.findByTestId("ecosystem-record")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("says so, and asks nothing, when no loader is given", () => {
    render(<EcosystemRecord load={undefined} />);
    expect(screen.getByText(ECOSYSTEM_COPY.notRequested)).toBeTruthy();
  });
});
describe("EcosystemRecord: wording and signals", () => {
  it("shows the level in words, never as 'safe'", async () => {
    render(<EcosystemRecord load={loaderOf(record())} />);
    const level = await screen.findByTestId("ecosystem-level");
    expect(level.textContent).toBe(ECOSYSTEM_COPY.level["none-found"]);
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/\bsafe\b/);
    expect(Object.values(ECOSYSTEM_COPY.level).join(" ").toLowerCase()).not.toMatch(/\bsafe\b/);
  });
  it("shows no incomplete note for a complete record", async () => {
    render(<EcosystemRecord load={loaderOf(record())} />);
    await screen.findByTestId("ecosystem-record");
    expect(screen.queryByTestId("ecosystem-incomplete")).toBeNull();
  });
  it("shows a Scorecard concern as a concern", async () => {
    const r = record({ project: ok({ scorecard: { overallScore: 2, checks: [{ name: "Maintained", score: 0 }] } }) });
    render(<EcosystemRecord load={loaderOf(r)} />);
    const card = await screen.findByTestId("ecosystem-scorecard");
    const concern = card.querySelector('[data-signal="scorecard-maintained"]');
    expect(concern?.getAttribute("data-kind")).toBe("concern");
    expect(concern?.textContent).toContain("Concern:");
    expect(card.querySelector('[data-signal="scorecard-low"]')?.textContent).toContain("Note:");
  });
  it("has no accessibility violations when it shows concerns, unknowns, or an error", async () => {
    const concerns = record({ packages: [rawPackage({ version: ok({ isDeprecated: true, deprecatedReason: "moved", licenses: [] }) })] });
    const first = render(<EcosystemRecord load={loaderOf(concerns)} />);
    await screen.findByTestId("ecosystem-record");
    await expectNoA11yViolations(first.container);
    first.unmount();
    const unknown = render(<EcosystemRecord load={loaderOf(record({ project: UNAVAILABLE, mapped: UNAVAILABLE, packages: [] }))} />);
    await screen.findByTestId("ecosystem-record");
    await expectNoA11yViolations(unknown.container);
    unknown.unmount();
    const failed = render(<EcosystemRecord load={vi.fn(async () => err({ code: "RATE_LIMITED" as const }))} />);
    await screen.findByRole("alert");
    await expectNoA11yViolations(failed.container);
  });
});