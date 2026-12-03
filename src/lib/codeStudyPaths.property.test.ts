import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CODE_STUDY_MAX_FILES, chooseFiles, entryPointsOf, exclusionOf, safeRepoPath, type TreeFile } from "./codeStudyPaths";
import { redactLine } from "./codeStudyText";

const PATHS = [
  "src/a.ts",
  "src/b.ts",
  "lib/c.js",
  "README.md",
  "package.json",
  "LICENSE",
  "dist/x.js",
  ".env",
  "tests/a.test.ts",
  "app/page.tsx",
  "index.ts",
  "src/app/api/x/route.ts",
  "public/logo.png",
  "node_modules/z/index.js",
];

describe("safeRepoPath (property)", () => {
  it("never returns a path with an empty, dot or dot-dot segment, a leading slash, or a backslash", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (s) => {
        const r = safeRepoPath(s);
        if (r === null) return;
        expect(r.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..")).toBe(true);
        expect(r.startsWith("/")).toBe(false);
        expect(r.includes("\\")).toBe(false);
      }),
    );
  });
});

describe("chooseFiles (property)", () => {
  it("never chooses more than the limit, never chooses a path twice, and never chooses an excluded file", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...PATHS), { maxLength: PATHS.length }), (paths) => {
        const files: TreeFile[] = paths.map((path, i) => ({ path, size: i * 10 }));
        const { choices } = chooseFiles(files, entryPointsOf(files, []));
        const chosen = choices.map((c) => c.path);
        expect(chosen.length).toBeLessThanOrEqual(CODE_STUDY_MAX_FILES);
        expect(new Set(chosen).size).toBe(chosen.length);
        for (const p of chosen) expect(exclusionOf(p)).toBeNull();
      }),
    );
  });

  it("accounts for every entry point: each one is either chosen or listed as not read, with a reason", () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...PATHS), { maxLength: PATHS.length }), (paths) => {
        const files: TreeFile[] = paths.map((path, i) => ({ path, size: i * 10 }));
        const entries = entryPointsOf(files, []);
        const { choices, unread } = chooseFiles(files, entries);
        const chosen = new Set(choices.map((c) => c.path));
        for (const e of entries) {
          const listed = unread.find((u) => u.path === e.path);
          expect(chosen.has(e.path) || (listed !== undefined && listed.why.length > 0)).toBe(true);
        }
      }),
    );
  });
});

describe("redactLine (property)", () => {
  it("removes a GitHub token body of any valid length from the line it sits in", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9]{20,40}$/), (body) => {
        expect(redactLine(`const t = "ghp_${body}";`)).not.toContain(body);
      }),
    );
  });
});
