import type { OwnDependenciesReport, OwnDependencyRow } from "../src/lib/ownDependencies";

/** One dependency row, as the dependencies route returns it. A range, so the installed version is unknown. */
export const depRow = (name: string, requested: string, over: Partial<OwnDependencyRow> = {}): OwnDependencyRow => ({
  ecosystem: "NPM",
  name,
  requested,
  installed: null,
  latest: null,
  status: "range",
  advisories: { state: "not-checked", count: null },
  recommendation: "The installed version is unknown. Read the lockfile.",
  url: null,
  ...over,
});

/** A dependency report whose root manifest was read. */
export const depsFixture = (over: Partial<OwnDependenciesReport> = {}): OwnDependenciesReport => ({
  owner: "acme",
  repo: "widget",
  checkedAt: "2026-06-15T12:00:00.000Z",
  state: "ready",
  complete: true,
  format: "package.json",
  runtimeCount: 2,
  devCount: 5,
  skipped: 0,
  rows: [depRow("left-pad", "^1.3.0"), depRow("lodash", "4.17.21")],
  counts: { current: 0, behind: 0, range: 2, unknown: 0, private: 0, withAdvisories: 0 },
  ...over,
});

/** A report for a state that has no rows. */
export const depsState = (state: "no-manifest" | "unreadable" | "unavailable"): OwnDependenciesReport =>
  depsFixture({
    state,
    complete: state !== "unavailable",
    format: null,
    runtimeCount: 0,
    devCount: 0,
    rows: [],
    counts: { current: 0, behind: 0, range: 0, unknown: 0, private: 0, withAdvisories: 0 },
  });
