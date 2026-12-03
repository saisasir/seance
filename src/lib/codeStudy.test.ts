import { describe, expect, it } from "vitest";
import { FILES, studyFixture, TREE } from "../../test/codeStudyFixtures";
import { finishStudy, planStudy } from "./codeStudy";
import { chooseFiles, entryPointsOf, exclusionOf, folderMap, readPackageManifest, safeRepoPath, treeFiles } from "./codeStudyPaths";
import { blobUrl, escapeMd, renderCodeStudyMarkdown } from "./codeStudyMarkdown";
import { countLines, isBinaryText, licenseIdentifier, quoteOf, redactLine, symbolsOf } from "./codeStudyText";

describe("safeRepoPath", () => {
  it("accepts plain relative paths and drops a leading ./", () => {
    expect(safeRepoPath("src/index.ts")).toBe("src/index.ts");
    expect(safeRepoPath("./src/index.ts")).toBe("src/index.ts");
  });

  it("refuses traversal, absolute paths, backslashes, empty segments and control characters", () => {
    for (const bad of ["../x", "a/../b", "/etc/passwd", "a\\b", "a//b", "a/./b", "", "a\u0007b", "a\nb"]) {
      expect(safeRepoPath(bad)).toBeNull();
    }
  });
});

describe("exclusionOf", () => {
  it("excludes secrets, lockfiles, minified files, vendored and generated folders, and binaries", () => {
    expect(exclusionOf(".env.local")).toBe("secret");
    expect(exclusionOf("keys/server.pem")).toBe("secret");
    expect(exclusionOf("package-lock.json")).toBe("lockfile");
    expect(exclusionOf("public/app.min.js")).toBe("minified");
    expect(exclusionOf("node_modules/left-pad/index.js")).toBe("vendored");
    expect(exclusionOf("dist/cli.js")).toBe("generated");
    expect(exclusionOf("public/logo.png")).toBe("binary");
  });

  it("does not exclude ordinary source files", () => {
    expect(exclusionOf("src/index.ts")).toBeNull();
    expect(exclusionOf("src/lib/util.ts")).toBeNull();
  });
});

describe("readPackageManifest", () => {
  const tree = new Set(["src/index.ts", "dist/cli.js"]);

  it("confirms declared paths that are in the file list, and marks the others uncertain", () => {
    const read = readPackageManifest(JSON.stringify({ main: "./src/index.ts", module: "lib/missing.js" }), tree);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.declared).toEqual([
      { path: "src/index.ts", source: "main", confidence: "confirmed", reason: null },
      {
        path: "lib/missing.js",
        source: "module",
        confidence: "uncertain",
        reason: "declared in package.json but not in the file list",
      },
    ]);
  });

  it("reads bin objects and nested export conditions, and skips type declarations", () => {
    const read = readPackageManifest(
      JSON.stringify({
        bin: { widget: "./dist/cli.js" },
        exports: { ".": { types: "./dist/index.d.ts", import: "./src/index.ts" } },
      }),
      tree,
    );
    if (!read.ok) throw new Error("expected a readable manifest");
    expect(read.declared.map((d) => [d.source, d.path])).toEqual([
      ["bin widget", "dist/cli.js"],
      ["exports", "src/index.ts"],
    ]);
  });

  it("counts unsafe declared paths as rejected and never uses them", () => {
    const read = readPackageManifest(JSON.stringify({ main: "../../etc/passwd" }), tree);
    if (!read.ok) throw new Error("expected a readable manifest");
    expect(read.declared).toEqual([]);
    expect(read.rejected).toBe(1);
  });

  it("says why a manifest cannot be used", () => {
    expect(readPackageManifest("{not json", tree)).toEqual({ ok: false, reason: "not valid JSON" });
    expect(readPackageManifest("[]", tree)).toEqual({ ok: false, reason: "not a JSON object" });
  });

  it("lists dependencies, with dev dependencies marked", () => {
    const read = readPackageManifest(JSON.stringify({ dependencies: { b: "1.0.0" }, devDependencies: { a: "^2" } }), tree);
    if (!read.ok) throw new Error("expected a readable manifest");
    expect(read.dependencies).toEqual([
      { name: "a", range: "^2", dev: true },
      { name: "b", range: "1.0.0", dev: false },
    ]);
    expect(read.dependencyCount).toBe(2);
  });
});

describe("entry points and file choice", () => {
  it("treats an index file as uncertain, and a Next.js route as inferred", () => {
    const files = treeFiles([
      { path: "src/index.ts", type: "blob", size: 10 },
      { path: "src/app/api/x/route.ts", type: "blob", size: 10 },
    ]).files;
    const entries = entryPointsOf(files, []);
    expect(entries.find((e) => e.path === "src/index.ts")?.confidence).toBe("uncertain");
    expect(entries.find((e) => e.path === "src/app/api/x/route.ts")?.confidence).toBe("inferred");
  });

  it("chooses metadata first and a confirmed entry before a large core file, and says why an entry was not read", () => {
    const files = treeFiles([
      { path: "README.md", type: "blob", size: 1 },
      { path: "src/huge.ts", type: "blob", size: 999_999 },
      { path: "src/main.ts", type: "blob", size: 5 },
      { path: "dist/cli.js", type: "blob", size: 5 },
    ]).files;
    const declared = [
      { path: "src/main.ts", source: "main", confidence: "confirmed" as const, reason: null },
      { path: "dist/cli.js", source: "bin", confidence: "confirmed" as const, reason: null },
    ];
    const { choices, unread } = chooseFiles(files, entryPointsOf(files, declared));
    expect(choices.map((c) => c.path)).toEqual(["README.md", "src/main.ts", "src/huge.ts"]);
    expect(unread).toEqual([{ path: "dist/cli.js", why: "not read: generated output folder" }]);
  });

  it("never picks more files than the mode allows", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ path: `src/f${i}.ts`, type: "blob", size: i }));
    const files = treeFiles(many).files;
    expect(chooseFiles(files, []).choices.length).toBe(12);
  });
});

describe("planStudy and finishStudy", () => {
  it("reads the fixture repository in full and counts every file", () => {
    const { report } = studyFixture();
    expect(report.status).toBe("ok");
    expect(report.complete).toBe(true);
    expect(report.coverage).toMatchObject({ discovered: 11, excluded: 5, inspectable: 6, selected: 6, read: 6, partial: 0, notSelected: 0 });
    expect(report.license).toEqual({ file: "LICENSE", identifier: "MIT" });
    expect(report.stack).toContain("Next.js (from package.json)");
  });

  it("names the generated entry point it did not read, with the reason", () => {
    const { report } = studyFixture();
    expect(report.notRead).toContainEqual({ path: "dist/cli.js", kind: "entry point", why: "not read: generated output folder" });
    expect(report.entryPoints.find((e) => e.path === "src/index.ts")).toMatchObject({ confidence: "confirmed", read: true });
  });

  it("lists the exported symbols with their line, and redacts a secret in the quoted line", () => {
    const { report } = studyFixture();
    const greet = report.symbols.find((s) => s.name === "greet");
    expect(greet).toMatchObject({ path: "src/index.ts", line: 3, kind: "function" });
    const key = report.symbols.find((s) => s.name === "apiKey");
    expect(key?.quote).toContain("[redacted]");
    expect(JSON.stringify(report)).not.toContain("sk-abcdefghijklmnop1234");
  });

  it("marks a read that GitHub did not answer, and makes the study incomplete", () => {
    const { report } = studyFixture({ overrides: { "src/lib/util.ts": { status: "unavailable" } } });
    expect(report.complete).toBe(false);
    expect(report.notRead).toContainEqual({ path: "src/lib/util.ts", kind: "selected file", why: "GitHub did not answer" });
    expect(report.coverage.read).toBe(5);
  });

  it("marks a cut file as partly read", () => {
    const { report } = studyFixture({
      overrides: { "src/index.ts": { status: "ok", text: FILES["src/index.ts"] ?? "", truncated: true, bytes: 40960 } },
    });
    expect(report.files.find((f) => f.path === "src/index.ts")?.state).toBe("partial");
    expect(report.coverage.partial).toBe(1);
  });

  it("says the file list is unavailable, reads nothing, and is incomplete", () => {
    const plan = planStudy({ tree: { status: "unavailable" }, rootManifest: { status: "absent" } });
    const report = finishStudy({
      plan,
      outcomes: new Map(),
      target: { owner: "acme", repo: "widget", branch: "main" },
      generatedAt: "2026-06-15T12:00:00.000Z",
      rootManifestUnavailable: false,
    });
    expect(report.status).toBe("unavailable");
    expect(report.complete).toBe(false);
    expect(report.files).toEqual([]);
  });

  it("does not claim a license when no license file was read", () => {
    const tree = TREE.filter((e) => e.path !== "LICENSE");
    const plan = planStudy({ tree: { status: "ok", entries: tree, truncated: false }, rootManifest: { status: "ok", text: FILES["package.json"] ?? "" } });
    expect(plan.choices.some((c) => c.path === "LICENSE")).toBe(false);
  });

  it("builds the folder map from the file list", () => {
    const { plan } = studyFixture();
    const map = folderMap(plan.files);
    expect(map.topLevel.find((t) => t.name === "src")).toMatchObject({ kind: "folder" });
    expect(map.topLevel.find((t) => t.name === "README.md")).toMatchObject({ kind: "file" });
    expect(map.languages[0]).toMatchObject({ language: "TypeScript" });
  });
});

describe("renderCodeStudyMarkdown", () => {
  it("states what was read and what was not, with GitHub links built from verified fields", () => {
    const { report } = studyFixture();
    const md = renderCodeStudyMarkdown(report);
    expect(md).toContain("# Code study: acme/widget");
    expect(md).toContain("Read 6 of 11 files.");
    expect(md).toContain(`[src/index.ts](${blobUrl(report, "src/index.ts")})`);
    expect(blobUrl(report, "src/index.ts")).toBe("https://github.com/acme/widget/blob/main/src/index.ts");
    expect(md).toContain("## Not read");
    expect(md).toContain("dist/cli.js");
  });

  it("escapes Markdown characters in repository text", () => {
    expect(escapeMd("a|b*c`d")).toBe("a\\|b\\*c\\`d");
    expect(escapeMd("line one\nline two")).toBe("line one line two");
  });
});

describe("text helpers", () => {
  it("redacts token shapes and secret assignments, and keeps other words", () => {
    const token = `ghp_${"a".repeat(36)}`;
    expect(redactLine(`const t = "${token}";`)).not.toContain("ghp_");
    expect(redactLine('password = "hunter2hunter2"')).toBe('password = "[redacted]"');
    expect(redactLine("const count = 3;")).toBe("const count = 3;");
  });

  it("strips control characters and cuts a long line to 160 characters", () => {
    expect(quoteOf("a\u0001b")).toBe("ab");
    expect(quoteOf("x".repeat(300)).length).toBe(160);
  });

  it("finds Python symbols and reads no symbols from other files", () => {
    expect(symbolsOf("app/main.py", "def run():\n    pass\nclass Model:\n").map((s) => [s.kind, s.name])).toEqual([
      ["function", "run"],
      ["class", "Model"],
    ]);
    expect(symbolsOf("notes.md", "export const x = 1;")).toEqual([]);
  });

  it("detects binary text and counts lines", () => {
    expect(isBinaryText("abc\u0000def")).toBe(true);
    expect(isBinaryText("plain text")).toBe(false);
    expect(countLines("")).toBe(0);
    expect(countLines("a")).toBe(1);
    expect(countLines("a\nb\n")).toBe(2);
  });

  it("identifies a known license, and says so when the text is unknown", () => {
    expect(licenseIdentifier("Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee")).toBe("ISC");
    expect(licenseIdentifier("Our own terms apply.")).toBe("unrecognised");
  });
});
