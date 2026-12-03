import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { NOW } from "../../test/fixtures";
import { OWN_DEPS_COPY } from "@/lib/copy";
import { buildOwnDependencies, type OwnDependenciesReport } from "@/lib/ownDependencies";
import { err, ok } from "@/lib/result";
import { OwnDependencies } from "./OwnDependencies";
import { reportPartsFor } from "./reportParts";

// .kiro/specs/own-dependencies, Requirement 4: the list sits in the ecosystem card, collapsed, with a plain line for each state.
const base = { owner: "acme", repo: "widget", now: NOW, format: "package.json", devCount: 0, latest: new Map(), advisories: new Map(), complete: true } as const;
const pkg = (name: string, o: Record<string, unknown> = {}) => ({ ecosystem: "NPM" as const, name, requested: "^1.0.0", installed: null, kind: "runtime" as const, privateOrLocal: false, ...o });

const readyReport = (): OwnDependenciesReport =>
  buildOwnDependencies({
    ...base,
    state: "ready",
    packages: [
      pkg("left-pad", { requested: "1.3.0", installed: "1.3.0" }),
      pkg("lodash", { requested: "4.17.20", installed: "4.17.20" }),
      pkg("mine", { requested: "file:../mine", privateOrLocal: true }),
    ],
    devCount: 2,
    latest: new Map([
      ["NPM:left-pad", { status: "ok", version: "1.3.0" }],
      ["NPM:lodash", { status: "ok", version: "4.17.21" }],
    ]),
    advisories: new Map([["NPM:lodash@4.17.20", 4]]),
  });

const loaderOf = (r: OwnDependenciesReport | null) => vi.fn(async () => (r === null ? err({ code: "INTERNAL_ERROR" as const }) : ok(r)));

describe("OwnDependencies", () => {
  it("shows the counts and the dev count, with the list collapsed behind a real button", async () => {
    render(<OwnDependencies load={loaderOf(readyReport())} />);
    const counts = await screen.findByTestId("own-dependencies-counts");
    expect(counts.textContent).toContain("1 current");
    expect(counts.textContent).toContain("1 behind the default version");
    expect(counts.textContent).toContain("1 with known advisories");
    expect(screen.getByText(OWN_DEPS_COPY.devCount(2))).toBeTruthy();
    const toggle = screen.getByRole("button", { name: `${OWN_DEPS_COPY.show} (3)` });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(toggle.getAttribute("aria-controls") as string)?.hidden).toBe(true);
  });

  it("opens each row with its status, versions, advisories and one plain recommendation", async () => {
    const user = userEvent.setup();
    render(<OwnDependencies load={loaderOf(readyReport())} />);
    await user.click(await screen.findByRole("button", { name: new RegExp(OWN_DEPS_COPY.show) }));
    const rows = screen.getAllByTestId("own-dependency-row");
    const lodash = rows.find((r) => within(r).queryByText("lodash", { exact: false }))!;
    expect(lodash.getAttribute("data-status")).toBe("behind");
    expect(lodash.textContent).toContain("4 known advisories (OSV)");
    expect(lodash.textContent).toContain("Installed 4.17.20, the registry's default version is 4.17.21");
    expect(within(lodash).getByRole("link", { name: /lodash/ }).getAttribute("href")).toBe("https://www.npmjs.com/package/lodash");
  });

  it("shows a private row with no link and no version", async () => {
    const user = userEvent.setup();
    render(<OwnDependencies load={loaderOf(readyReport())} />);
    await user.click(await screen.findByRole("button", { name: new RegExp(OWN_DEPS_COPY.show) }));
    const mine = screen.getAllByTestId("own-dependency-row").find((r) => r.getAttribute("data-status") === "private")!;
    expect(within(mine).queryByRole("link")).toBeNull();
    expect(mine.textContent).toContain(OWN_DEPS_COPY.statusLabel.private);
  });

  it("says plainly when there is no manifest, and when it cannot be read", async () => {
    render(<OwnDependencies load={loaderOf(buildOwnDependencies({ ...base, state: "no-manifest", format: null, packages: [] }))} />);
    expect(await screen.findByText(OWN_DEPS_COPY.noManifest)).toBeTruthy();
  });

  it("says unreadable for a manifest that cannot be parsed", async () => {
    render(<OwnDependencies load={loaderOf(buildOwnDependencies({ ...base, state: "unreadable", format: null, packages: [] }))} />);
    expect(await screen.findByText(OWN_DEPS_COPY.unreadable)).toBeTruthy();
  });

  it("says when some answers are missing, so unknown is not read as safe", async () => {
    render(<OwnDependencies load={loaderOf(buildOwnDependencies({ ...base, state: "ready", packages: [pkg("x", { installed: "1.0.0" })], complete: false }))} />);
    expect(await screen.findByText(OWN_DEPS_COPY.incomplete)).toBeTruthy();
  });

  it("shows an error with a retry that asks again", async () => {
    const user = userEvent.setup();
    const load = vi.fn(async () => err({ code: "RATE_LIMITED" as const }));
    render(<OwnDependencies load={load} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: OWN_DEPS_COPY.retry }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it("renders nothing when no loader is given", () => {
    const { container } = render(<OwnDependencies load={undefined} />);
    expect(container.textContent).toBe("");
  });

  it("asks the dependencies part from its own route, with the repository URL", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(readyReport()));
    await reportPartsFor("https://github.com/acme/widget", { fetch }).dependencies!(new AbortController().signal);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/report/dependencies");
    expect(JSON.parse(String(init.body))).toEqual({ url: "https://github.com/acme/widget" });
  });

  it("has no accessibility violations, collapsed and open", async () => {
    const user = userEvent.setup();
    const { container } = render(<OwnDependencies load={loaderOf(readyReport())} />);
    await screen.findByTestId("own-dependencies-counts");
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole("button", { name: new RegExp(OWN_DEPS_COPY.show) }));
    await expectNoA11yViolations(container);
  });
});