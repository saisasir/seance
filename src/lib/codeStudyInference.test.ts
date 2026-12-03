import { describe, expect, it } from "vitest";
import { runStudy } from "../../test/codeStudyFixtures";
import { entryPointsOf, treeFiles } from "./codeStudyPaths";

describe("inferred entry points by convention (task 33)", () => {
  const files = treeFiles([
    { path: "cmd/tool/main.go", type: "blob", size: 1 },
    { path: "src/main.rs", type: "blob", size: 1 },
    { path: "src/bin/x.rs", type: "blob", size: 1 },
    { path: "main.py", type: "blob", size: 1 },
  ]).files;

  it.each(["cmd/tool/main.go", "src/main.rs", "src/bin/x.rs", "main.py"])("infers %s", (path) => {
    const entry = entryPointsOf(files, []).find((e) => e.path === path);
    expect(entry?.confidence).toBe("inferred");
  });
});

describe("an index file in a workspace package is uncertain (task 33)", () => {
  it("is not a confirmed entry point, and names its package", () => {
    const files = treeFiles([{ path: "packages/ui/src/index.tsx", type: "blob", size: 1 }]).files;
    const entry = entryPointsOf(files, [], ["packages/ui"]).find((e) => e.path === "packages/ui/src/index.tsx");
    expect(entry).toMatchObject({ confidence: "uncertain", package: "packages/ui" });
  });
});

describe("the note names packages that were not read (task 33)", () => {
  it("says how many workspace packages were found and how many were not read", () => {
    const tree = [{ path: "package.json", type: "blob", size: 1 }, ...[1, 2, 3, 4, 5].map((i) => ({ path: `packages/p${i}/package.json`, type: "blob", size: 1 }))];
    const files: Record<string, string> = { "package.json": JSON.stringify({ name: "mono", workspaces: ["packages/*"] }) };
    for (let i = 1; i <= 5; i++) files[`packages/p${i}/package.json`] = JSON.stringify({ name: `p${i}` });
    const { report } = runStudy({ tree, files });
    expect(report.packagesTotal).toBe(5);
    expect(report.notes.join(" ")).toContain("The other 2 were not read.");
  });
});