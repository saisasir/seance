import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MONOREPO_FILES, MONOREPO_TREE, runStudy, studyFixture } from "../../test/codeStudyFixtures";
import { codeDeepRequestSchema, codeStudyReportSchema, planStudy } from "./codeStudy";
import { renderCodeStudyMarkdown } from "./codeStudyMarkdown";
import {
  MODE_LIMITS,
  STUDY_MODES,
  chooseFiles,
  discoverWorkspaces,
  entryPointsOf,
  exclusionOf,
  globMatch,
  layersOf,
  pnpmWorkspacePatterns,
  treeFiles,
  type RawTreeEntry,
} from "./codeStudyPaths";

describe("globMatch", () => {
  it("matches one segment with *, any number of segments with **, and wildcards inside a segment", () => {
    expect(globMatch("packages/*", "packages/core")).toBe(true);
    expect(globMatch("packages/*", "packages/core/src")).toBe(false);
    expect(globMatch("packages/**", "packages/core/src")).toBe(true);
    expect(globMatch("packages/**/core", "packages/core")).toBe(true);
    expect(globMatch("**/web", "apps/web")).toBe(true);
    expect(globMatch("apps/*/src", "apps/web/src")).toBe(true);
    expect(globMatch("pkg-*", "pkg-a")).toBe(true);
    expect(globMatch("pkg-*", "pk")).toBe(false);
  });

  it("never throws and answers quickly for any pattern and path (property)", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), fc.string({ maxLength: 120 }), (pattern, path) => {
        expect(typeof globMatch(pattern, path)).toBe("boolean");
      }),
    );
  });

  it("is not slow on a long run of stars", () => {
    const started = Date.now();
    globMatch("*".repeat(60) + "x", "a".repeat(200));
    globMatch("**/".repeat(30) + "x", "a/".repeat(40));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("workspaces", () => {
  it("reads the package globs from a pnpm workspace file", () => {
    const text = "packages:\n  - 'packages/*'\n  - \"apps/*\"  # apps\n  - '!apps/old'\nother: x\n";
    expect(pnpmWorkspacePatterns(text)).toEqual(["packages/*", "apps/*", "!apps/old"]);
  });

  it("finds the package directories the globs match, drops the excluded ones, and counts them all", () => {
    const files = treeFiles(MONOREPO_TREE).files;
    const rootText = MONOREPO_FILES["package.json"] ?? "";
    const all = discoverWorkspaces({ files, rootText, pnpmText: null, limit: 10 });
    expect(all.dirs).toEqual(["apps/web", "packages/core", "packages/ui"]);
    expect(all.total).toBe(3);
    const some = discoverWorkspaces({ files, rootText, pnpmText: null, limit: 2 });
    expect(some.dirs).toEqual(["apps/web", "packages/core"]);
    expect(some.total).toBe(3);
  });

  it("accepts the object form, ignores unsafe patterns, and finds nothing without workspaces", () => {
    const files = treeFiles(MONOREPO_TREE).files;
    const object = JSON.stringify({ workspaces: { packages: ["packages/ui", "../escape", "/abs"] } });
    expect(discoverWorkspaces({ files, rootText: object, pnpmText: null, limit: 5 }).dirs).toEqual(["packages/ui"]);
    expect(discoverWorkspaces({ files, rootText: JSON.stringify({ name: "x" }), pnpmText: null, limit: 5 })).toEqual({ dirs: [], total: 0, patterns: 0, error: null, unchecked: 0 });
    expect(discoverWorkspaces({ files, rootText: "{not json", pnpmText: null, limit: 5 }).dirs).toEqual([]);
  });

  it("never matches a package under a vendored folder", () => {
    const files = treeFiles([{ path: "packages/node_modules/x/package.json", type: "blob", size: 1 }]).files;
    const text = JSON.stringify({ workspaces: ["packages/**"] });
    expect(discoverWorkspaces({ files, rootText: text, pnpmText: null, limit: 5 }).dirs).toEqual([]);
  });
});

describe("a monorepo study", () => {
  it("reads each package manifest, labels each entry point with its package, and lists the packages", () => {
    const { report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES });
    expect(report.packagesTotal).toBe(3);
    expect(report.packages.map((p) => p.dir)).toEqual(["", "apps/web", "packages/core", "packages/ui"]);
    expect(report.packages.find((p) => p.dir === "packages/core")).toMatchObject({ name: "@mono/core", manifestRead: true, entryPoints: 2 });
    const cli = report.entryPoints.find((e) => e.path === "packages/core/src/cli.ts");
    expect(cli).toMatchObject({ confidence: "confirmed", package: "packages/core", read: true });
    expect(report.entryPoints.some((e) => e.path.startsWith("packages/legacy"))).toBe(false);
  });

  it("takes one package after another so none uses the whole file budget", () => {
    const { plan } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES });
    const entryOrder = plan.choices.filter((c) => c.tier === "entry").map((c) => c.path);
    expect(entryOrder).toEqual(["apps/web/server.ts", "packages/core/src/index.ts", "packages/ui/src/index.tsx", "packages/core/src/cli.ts"]);
  });

  it("reads 12 files in Standard mode, with no data file and no test file, because entry points came first", () => {
    const { plan, report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES });
    expect(plan.choices.length).toBe(12);
    expect(plan.choices.some((c) => c.tier === "data")).toBe(false);
    expect(plan.choices.some((c) => c.tier === "test")).toBe(false);
    expect(report.coverage).toMatchObject({ maxFiles: 12, read: 12 });
  });

  it("reads the data file, the test and the left-over code file in Deep mode, and lists every entry point as read", () => {
    const { plan, report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES, mode: "deep" });
    expect(plan.choices.find((c) => c.path === "packages/core/src/db/schema.ts")?.tier).toBe("data");
    expect(plan.choices.some((c) => c.tier === "test")).toBe(true);
    expect(report.mode).toBe("deep");
    expect(report.coverage.maxFiles).toBe(30);
    expect(report.entryPoints.every((e) => e.read)).toBe(true);
    expect(report.notRead).toEqual([]);
  });

  it("reads the architecture from folder names, and says it is approximate", () => {
    const { report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES });
    const roles = report.layers.map((l) => l.role);
    expect(roles).toContain("Tests");
    expect(roles).toContain("User interface");
    expect(report.notes.join(" ")).toContain("architecture overview is read from folder names");
    expect(layersOf(treeFiles(MONOREPO_TREE).files).length).toBeGreaterThan(0);
  });

  it("is a valid report for every mode", () => {
    for (const mode of STUDY_MODES) {
      const { report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES, mode });
      expect(codeStudyReportSchema.safeParse(report).success).toBe(true);
    }
  });

  it("renders the packages, the architecture, the mode and the budget in CODE_STUDY.md", () => {
    const { report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES, mode: "deep" });
    const md = renderCodeStudyMarkdown(report);
    expect(md).toContain("Mode: Deep.");
    expect(md).toContain("## Packages");
    expect(md).toContain("(root)");
    expect(md).toContain("packages/core");
    expect(md).toContain("## Architecture overview (read from folder names, approximate)");
    expect(md).toContain("Byte budget: 900 KB.");
  });
});

describe("limits that stop a study", () => {
  it("lists a file skipped for the byte budget with the reason, and still counts the study as complete", () => {
    const { report } = studyFixture({ overrides: { "src/lib/util.ts": { status: "skipped", reason: "byte-budget" } } });
    expect(report.coverage.skippedByBudget).toBe(1);
    expect(report.complete).toBe(true);
    expect(report.notRead).toContainEqual({ path: "src/lib/util.ts", kind: "selected file", why: "not read: byte budget reached" });
    expect(report.notes.join(" ")).toContain("byte budget (480 KB) was reached");
  });

  it("lists a file skipped for the time limit and marks the study incomplete so it is not cached", () => {
    const { report } = studyFixture({ overrides: { "src/index.ts": { status: "skipped", reason: "time-limit" } } });
    expect(report.coverage.skippedByTime).toBe(1);
    expect(report.complete).toBe(false);
    expect(report.notRead).toContainEqual({ path: "src/index.ts", kind: "entry point", why: "not read: time limit reached" });
  });

  it("names the oversized file list instead of reading it", () => {
    const plan = planStudy({ tree: { status: "too-large" }, rootManifest: { status: "absent" } });
    expect(plan.status).toBe("unavailable");
    expect(plan.notes[0]).toContain("larger than Séance reads");
  });

  it("keeps a report valid, and says so, when there are more entry points than it lists", () => {
    const routes: RawTreeEntry[] = Array.from({ length: 250 }, (_, i) => ({ path: `app/r${i}/route.ts`, type: "blob", size: 10 + i }));
    const { report } = runStudy({ tree: routes, files: {} });
    expect(codeStudyReportSchema.safeParse(report).success).toBe(true);
    expect(report.entryPoints.length).toBe(200);
    expect(report.notes.join(" ")).toContain("50 more entry points were found and are not listed");
    expect(report.notRead.length).toBe(200);
    expect(report.notes.join(" ")).toContain("more files that were not read are not listed");
  });
});

describe("the deep request", () => {
  it("accepts deep and extensive, and refuses standard, a missing mode and a missing URL", () => {
    expect(codeDeepRequestSchema.safeParse({ url: "https://github.com/a/b", mode: "deep" }).success).toBe(true);
    expect(codeDeepRequestSchema.safeParse({ url: "https://github.com/a/b", mode: "extensive" }).success).toBe(true);
    expect(codeDeepRequestSchema.safeParse({ url: "https://github.com/a/b", mode: "standard" }).success).toBe(false);
    expect(codeDeepRequestSchema.safeParse({ url: "https://github.com/a/b" }).success).toBe(false);
    expect(codeDeepRequestSchema.safeParse({ mode: "deep" }).success).toBe(false);
  });
});

describe("chooseFiles in every mode (property)", () => {
  const paths = [...new Set([...MONOREPO_TREE.map((e) => e.path), ".env", "dist/x.js", "node_modules/z/index.js", "app/page.tsx", "src/main.py", "cmd/tool/main.go"])];

  it("never passes the file limit, never repeats a file, never picks an excluded file, and accounts for every entry point", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...paths), { maxLength: paths.length }), fc.constantFrom(...STUDY_MODES), (chosenPaths, mode) => {
        const files = treeFiles(chosenPaths.map((path, i) => ({ path, type: "blob", size: (i + 1) * 17 }))).files;
        const entries = entryPointsOf(files, [], ["apps/web", "packages/core", "packages/ui"]);
        const { choices, unread } = chooseFiles(files, entries, { mode });
        const picked = choices.map((c) => c.path);
        expect(picked.length).toBeLessThanOrEqual(MODE_LIMITS[mode].maxFiles);
        expect(new Set(picked).size).toBe(picked.length);
        for (const p of picked) expect(exclusionOf(p)).toBeNull();
        for (const e of entries) {
          const listed = unread.find((u) => u.path === e.path);
          expect(picked.includes(e.path) || (listed !== undefined && listed.why.length > 0)).toBe(true);
        }
      }),
    );
  });
});

describe("more entry points than a mode can read", () => {
  const EXPORTS = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`./e${i}`, `./src/e${i}.ts`]));
  const tree: RawTreeEntry[] = [
    { path: "package.json", type: "blob", size: 900 },
    ...Array.from({ length: 40 }, (_, i) => ({ path: `src/e${i}.ts`, type: "blob", size: 100 + i })),
  ];
  const files = { "package.json": JSON.stringify({ name: "many", exports: EXPORTS }) };

  it("reads no more files than the mode allows, and lists every entry point it did not read with the reason", () => {
    const expected = { standard: 29, deep: 11, extensive: 0 } as const;
    for (const mode of STUDY_MODES) {
      const { plan, report } = runStudy({ tree, files, mode });
      expect(plan.choices.length).toBeLessThanOrEqual(MODE_LIMITS[mode].maxFiles);
      const unreadEntries = report.notRead.filter((n) => n.kind === "entry point");
      expect(unreadEntries.length).toBe(expected[mode]);
      for (const n of unreadEntries) expect(n.why).toContain("file limit");
      expect(report.entryPoints.length).toBe(40);
      expect(report.entryPoints.filter((e) => e.read).length).toBe(40 - expected[mode]);
    }
  });
});
