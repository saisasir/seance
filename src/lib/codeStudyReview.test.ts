import { describe, expect, it } from "vitest";
import { FILES, runStudy, TREE } from "../../test/codeStudyFixtures";
import { planStudy } from "./codeStudy";
import { renderCodeStudyMarkdown } from "./codeStudyMarkdown";
import { discoverWorkspaces, pnpmWorkspacePatterns, treeFiles, type TreeFile } from "./codeStudyPaths";
import { quoteOf } from "./codeStudyText";

const TOKEN = "ghp_" + "a".repeat(36);

// Task 24: a credential inside a dependency range is redacted before it is exported.
describe("dependency ranges are redacted (task 24)", () => {
  it("does not keep a token in the report or in CODE_STUDY.md", () => {
    const pkg = JSON.stringify({ name: "x", dependencies: { widget: `git+https://user:${TOKEN}@github.com/a/b.git` } });
    const { report } = runStudy({ tree: TREE, files: { ...FILES, "package.json": pkg } });
    expect(JSON.stringify(report)).not.toContain(TOKEN);
    expect(renderCodeStudyMarkdown(report)).not.toContain(TOKEN);
    expect(report.dependencies.items[0]?.range).toContain("[redacted]");
  });
});

// Task 25: the workspaces field is checked with a Zod schema, and a wrong shape is reported.
describe("workspaces are validated with Zod (task 25)", () => {
  const files = treeFiles([{ path: "packages/a/package.json", type: "blob", size: 1 }]).files;

  it("reads the object form that npm and Yarn use", () => {
    const r = discoverWorkspaces({ files, rootText: JSON.stringify({ workspaces: { packages: ["packages/*"] } }), pnpmText: null, limit: 5 });
    expect(r.dirs).toEqual(["packages/a"]);
    expect(r.error).toBeNull();
  });

  it("reports a workspaces field of the wrong shape, and matches nothing", () => {
    const r = discoverWorkspaces({ files, rootText: JSON.stringify({ workspaces: 5 }), pnpmText: null, limit: 5 });
    expect(r.dirs).toEqual([]);
    expect(r.error).toBe("the workspaces field has an unexpected shape");
  });
});

// Task 26: a package.json that is not JSON gives a typed error, which the plan turns into a note.
describe("a bad root package.json is reported (task 26)", () => {
  it("returns a typed error instead of failing silently", () => {
    const r = discoverWorkspaces({ files: [], rootText: "{not json", pnpmText: null, limit: 5 });
    expect(r.error).toBe("package.json is not valid JSON");
  });

  it("names the error in the plan's notes", () => {
    const plan = planStudy({ tree: { status: "ok", entries: TREE, truncated: false }, rootManifest: { status: "absent" }, workspaceError: "package.json is not valid JSON" });
    expect(plan.notes.join(" ")).toContain("The workspace globs were not read: package.json is not valid JSON.");
  });
});

// Task 27: a repository with many package.json files is checked up to the cap, and the rest is counted.
describe("the package check has a cap (task 27)", () => {
  it("checks 2,000 package.json files and counts the other 500 as unchecked", () => {
    const files: TreeFile[] = Array.from({ length: 2500 }, (_, i) => ({ path: `packages/p${i}/package.json`, size: 1 }));
    const r = discoverWorkspaces({ files, rootText: JSON.stringify({ workspaces: ["packages/*"] }), pnpmText: null, limit: 10_000 });
    expect(r.total).toBe(2000);
    expect(r.unchecked).toBe(500);
    expect(r.dirs.length).toBeLessThanOrEqual(10_000);
  });
});

// Task 28: the regexes that were quadratic are gone, and a long line returns quickly.
describe("long lines are handled in linear time (task 28)", () => {
  it("reads pnpm patterns and strips comments", () => {
    expect(pnpmWorkspacePatterns("packages:\n  - 'packages/*'  # apps below\n  - \"apps/*\"\n")).toEqual(["packages/*", "apps/*"]);
  });

  it("parses a 40 KB line of spaces in under 500 ms", () => {
    const text = "packages:\n  -" + " ".repeat(40_000) + "x\n";
    const started = performance.now();
    pnpmWorkspacePatterns(text);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("redacts and shortens a 40 KB symbol line in under 500 ms", () => {
    const line = "export const x = " + "token".repeat(8_000);
    const started = performance.now();
    const quote = quoteOf(line);
    expect(performance.now() - started).toBeLessThan(500);
    expect(quote.length).toBeLessThanOrEqual(160);
  });
});