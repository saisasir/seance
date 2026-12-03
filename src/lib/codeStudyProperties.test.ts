import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FILES, studyFixture } from "../../test/codeStudyFixtures";
import { readPackageManifest, safeRepoPath, discoverWorkspaces, treeFiles, type TreeFile } from "./codeStudyPaths";

describe("readPackageManifest (property, task 34)", () => {
  it("never throws, and declares only safe paths", () => {
    fc.assert(
      fc.property(fc.record({ main: fc.string({ maxLength: 80 }), module: fc.string({ maxLength: 80 }), bin: fc.string({ maxLength: 80 }) }), (pkg) => {
        const r = readPackageManifest(JSON.stringify(pkg), new Set());
        if (r.ok) for (const d of r.declared) expect(safeRepoPath(d.path)).toBe(d.path);
      }),
    );
  });

  it("never throws on arbitrary text", () => {
    fc.assert(fc.property(fc.string({ maxLength: 200 }), (text) => {
      expect(typeof readPackageManifest(text, new Set()).ok).toBe("boolean");
    }));
  });
});

describe("discoverWorkspaces (property, task 34)", () => {
  const paths = ["packages/a/package.json", "packages/legacy/package.json", "apps/w/package.json", "tools/x/package.json"];
  const files: TreeFile[] = paths.map((path) => ({ path, size: 1 }));

  it("never exceeds its limit, and never returns an excluded directory", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("packages/*", "apps/*", "!packages/legacy", "packages/**", "tools/x"), { maxLength: 5 }),
        fc.integer({ min: 0, max: 6 }),
        (patterns, limit) => {
          const r = discoverWorkspaces({ files, rootText: JSON.stringify({ workspaces: patterns }), pnpmText: null, limit });
          expect(r.dirs.length).toBeLessThanOrEqual(limit);
          if (patterns.includes("!packages/legacy")) expect(r.dirs).not.toContain("packages/legacy");
        },
      ),
    );
  });
});

describe("treeFiles (property, task 34)", () => {
  it("accounts for every entry: files, unsafe blobs and non-blobs add up to the total", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ path: fc.string({ maxLength: 30 }), type: fc.constantFrom("blob", "tree", "commit") }), { maxLength: 20 }),
        (entries) => {
          const { files, invalidPaths } = treeFiles(entries);
          const nonBlob = entries.filter((e) => e.type !== "blob").length;
          expect(files.length + invalidPaths + nonBlob).toBe(entries.length);
        },
      ),
    );
  });
});

describe("the coverage adds up (property, task 34)", () => {
  const base = studyFixture().plan.choices.map((c) => c.path);
  const outcome = {
    ok: { status: "ok" as const, text: "x", truncated: false, bytes: 1 },
    unavailable: { status: "unavailable" as const },
    "not-found": { status: "not-found" as const },
    skipped: { status: "skipped" as const, reason: "byte-budget" as const },
  };

  it("selected = read + partial + selected files not read, for any mix of answers", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("ok", "unavailable", "not-found", "skipped"), { minLength: base.length, maxLength: base.length }), (kinds) => {
        const overrides: Record<string, (typeof outcome)[keyof typeof outcome]> = {};
        base.forEach((path, i) => {
          overrides[path] = outcome[kinds[i] as keyof typeof outcome];
        });
        const { report } = studyFixture({ overrides });
        const chosen = new Set(base);
        const notReadChosen = report.notRead.filter((n) => chosen.has(n.path)).length;
        expect(report.coverage.selected).toBe(report.coverage.read + report.coverage.partial + notReadChosen);
      }),
    );
  });
});