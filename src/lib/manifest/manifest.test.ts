import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_MANIFEST_BYTES, MAX_PACKAGES } from "./types";
import { parseManifest, parseManifestFiles } from "./index";
import { isPrivateNpmSpec, normalisePypiName } from "./spec";

// .kiro/specs/dependency-checkup, Requirement 1 and properties P5, P7, P8.
const ok = (text: string, filename?: string, includeDev = false) => {
  const r = parseManifest(text, { ...(filename && { filename }), includeDev });
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code}`);
  return r.value;
};

describe("package.json", () => {
  const pkg = JSON.stringify({
    dependencies: { left: "^1.0.0", exact: "2.3.4", local: "file:../x", gh: "user/repo", wsp: "workspace:*", tag: "latest" },
    devDependencies: { vitest: "^4.0.0" },
  });
  it("lists runtime packages, and dev packages separately by default", () => {
    const m = ok(pkg, "package.json");
    expect(m.format).toBe("package.json");
    expect(m.packages.map((p) => p.name)).toEqual(["left", "exact", "local", "gh", "wsp", "tag"]);
    expect(m.devPackages.map((p) => p.name)).toEqual(["vitest"]);
  });
  it("checks dev packages when asked, marked as dev", () => {
    const m = ok(pkg, "package.json", true);
    expect(m.packages.at(-1)).toMatchObject({ name: "vitest", kind: "dev" });
    expect(m.devPackages).toEqual([]);
  });
  it("takes an exact pin as installed and a range as unknown", () => {
    const m = ok(pkg, "package.json");
    expect(m.packages.find((p) => p.name === "exact")?.installed).toBe("2.3.4");
    expect(m.packages.find((p) => p.name === "left")?.installed).toBeNull();
  });
  it("marks file, link, workspace, git and user/repo specs as private or local", () => {
    const m = ok(pkg, "package.json");
    const priv = m.packages.filter((p) => p.privateOrLocal).map((p) => p.name);
    expect(priv).toEqual(["local", "gh", "wsp"]);
    for (const spec of ["link:../a", "git+https://x/y.git", "git://x/y", "https://x/y.tgz", "./a", "../a", "/abs", "~/a", "C:\\a", "npm:other@1", "github:a/b"]) {
      expect(isPrivateNpmSpec(spec), spec).toBe(true);
    }
    for (const spec of ["^1.2.3", "~1", "1.x", "*", ">=1 <2", "latest", "1.2.3-beta.1", "1 || 2"]) {
      expect(isPrivateNpmSpec(spec), spec).toBe(false);
    }
  });
  it("detects the format from the content when there is no file name", () => {
    expect(ok(pkg).format).toBe("package.json");
  });
});

describe("package-lock.json", () => {
  const v3 = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      "": { dependencies: { left: "^1.0.0", "@s/n": "^2.0.0" }, devDependencies: { dev1: "^3.0.0" } },
      "node_modules/left": { version: "1.4.2" },
      "node_modules/left/node_modules/deep": { version: "9.9.9" },
      "node_modules/@s/n": { version: "2.1.0" },
      "node_modules/dev1": { version: "3.1.0", dev: true },
      "node_modules/trans": { version: "5.0.0" },
    },
  });
  it("v3 gives the direct dependencies with installed versions", () => {
    const m = ok(v3, "package-lock.json", true);
    expect(m.packages.map((p) => [p.name, p.installed, p.kind])).toEqual([
      ["left", "1.4.2", "runtime"],
      ["@s/n", "2.1.0", "runtime"],
      ["dev1", "3.1.0", "dev"],
    ]);
  });
  it("v1 lists the top-level dependencies", () => {
    const v1 = JSON.stringify({ lockfileVersion: 1, dependencies: { a: { version: "1.0.0" }, b: { version: "2.0.0", dev: true }, c: { version: "git+https://x/y" } } });
    const m = ok(v1, "package-lock.json", true);
    expect(m.packages.map((p) => [p.name, p.installed, p.kind, p.privateOrLocal])).toEqual([
      ["a", "1.0.0", "runtime", false],
      ["c", null, "runtime", true],
      ["b", "2.0.0", "dev", false],
    ]);
  });
  it("v2 prefers the packages map", () => {
    const v2 = JSON.stringify({ lockfileVersion: 2, packages: { "": { dependencies: { a: "^1" } }, "node_modules/a": { version: "1.2.3" } }, dependencies: { zzz: { version: "1.0.0" } } });
    expect(ok(v2, "package-lock.json").packages.map((p) => p.name)).toEqual(["a"]);
  });
  it("a link entry is local", () => {
    const l = JSON.stringify({ lockfileVersion: 3, packages: { "": { dependencies: { a: "^1" } }, "node_modules/a": { link: true, resolved: "../a" } } });
    expect(ok(l, "package-lock.json").packages[0]).toMatchObject({ name: "a", privateOrLocal: true, installed: null });
  });
  it("a lockfile next to a package.json fills in installed versions", () => {
    const r = parseManifestFiles([
      { name: "package.json", text: JSON.stringify({ dependencies: { left: "^1.0.0", other: "^2.0.0" } }) },
      { name: "package-lock.json", text: v3 },
    ]);
    if (!r.ok) throw new Error("expected ok");
    expect(r.value.packages.map((p) => [p.name, p.installed])).toEqual([["left", "1.4.2"], ["other", null]]);
  });
});

describe("requirements.txt", () => {
  const txt = [
    "# comment",
    "Requests==2.31.0  # pinned",
    "flask>=2.0,<3",
    "Django_Rest.Framework[extra]~=3.14 ; python_version >= '3.8'",
    "numpy",
    "-r other.txt",
    "--index-url https://example.org/simple",
    "-e git+https://github.com/a/b.git#egg=b",
    "mylib @ https://example.org/mylib.zip",
    "git+https://github.com/a/c.git",
    "./local/dir",
    "pinned==1.0 \\",
    "    --hash=sha256:abc",
  ].join("\n");
  it("reads names, normalises them and takes exact pins as installed", () => {
    const m = ok(txt, "requirements.txt");
    expect(m.packages.map((p) => [p.name, p.installed, p.privateOrLocal])).toEqual([
      ["requests", "2.31.0", false],
      ["flask", null, false],
      ["django-rest-framework", null, false],
      ["numpy", null, false],
      ["mylib", null, true],
      ["pinned", "1.0", false],
    ]);
    expect(m.ignored).toBeGreaterThanOrEqual(4);
  });
  it("normalises names per PEP 503", () => {
    expect(normalisePypiName("Foo__Bar.baz--Qux")).toBe("foo-bar-baz-qux");
  });
  it("a range or a wildcard is not an installed version", () => {
    const m = ok("a==1.*\nb==1.0,!=1.0.1\nc===2.0", "requirements.txt");
    expect(m.packages.map((p) => p.installed)).toEqual([null, null, "2.0"]);
  });
});

describe("pyproject.toml", () => {
  const toml = `
[project]
name = "demo"
dependencies = [
  "requests>=2.0",   # comment
  "Click==8.1.7",
  'pkg @ https://x/y.whl',
]

[project.optional-dependencies]
extra = ["ignored"]

[tool.poetry.dependencies]
python = "^3.10"
httpx = "^0.27"
exact = "1.2.3"
gitdep = { git = "https://github.com/a/b.git" }
pathdep = { path = "../x" }
tabled = { version = "^2.0", extras = ["a", "b"] }

[tool.poetry.group.dev.dependencies]
pytest = "^8"

[dependency-groups]
lint = ["ruff>=0.5"]
`;
  it("reads PEP 621 and Poetry dependencies", () => {
    const m = ok(toml, "pyproject.toml", true);
    expect(m.packages.map((p) => [p.name, p.installed, p.privateOrLocal, p.kind])).toEqual([
      ["requests", null, false, "runtime"],
      ["click", "8.1.7", false, "runtime"],
      ["pkg", null, true, "runtime"],
      ["httpx", null, false, "runtime"],
      ["exact", "1.2.3", false, "runtime"],
      ["gitdep", null, true, "runtime"],
      ["pathdep", null, true, "runtime"],
      ["tabled", null, false, "runtime"],
      ["pytest", null, false, "dev"],
      ["ruff", null, false, "dev"],
    ]);
  });
  it("does not check dev groups by default", () => {
    const m = ok(toml, "pyproject.toml");
    expect(m.devPackages.map((p) => p.name)).toEqual(["pytest", "ruff"]);
  });
});

describe("limits and errors", () => {
  it("refuses input over 200 KB with TOO_LARGE", () => {
    const r = parseManifest("a".repeat(MAX_MANIFEST_BYTES + 1), { filename: "requirements.txt" });
    expect(r).toEqual({ ok: false, error: { code: "TOO_LARGE" } });
  });
  it("counts bytes, not characters", () => {
    const r = parseManifest("é".repeat(MAX_MANIFEST_BYTES / 2 + 1), { filename: "requirements.txt" });
    expect(r).toEqual({ ok: false, error: { code: "TOO_LARGE" } });
  });
  it("keeps 150 packages and says how many were skipped", () => {
    const deps = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`p${i}`, "^1.0.0"]));
    const m = ok(JSON.stringify({ dependencies: deps }), "package.json");
    expect(m.packages).toHaveLength(MAX_PACKAGES);
    expect(m.skipped).toBe(10);
  });
  it("broken JSON is UNREADABLE, unknown text is UNKNOWN_FORMAT, an empty manifest is NO_PACKAGES", () => {
    expect(parseManifest("{ nope", { filename: "package.json" })).toEqual({ ok: false, error: { code: "UNREADABLE" } });
    expect(parseManifest("hello world, this is not a manifest", {})).toEqual({ ok: false, error: { code: "UNKNOWN_FORMAT" } });
    expect(parseManifest("{}", { filename: "package.json" })).toEqual({ ok: false, error: { code: "NO_PACKAGES" } });
    expect(parseManifest("", {})).toEqual({ ok: false, error: { code: "UNKNOWN_FORMAT" } });
  });
  it("a package named __proto__ is an ordinary entry and leaves Object.prototype alone", () => {
    const text = '{"dependencies":{"__proto__":"^1.0.0","constructor":"^1.0.0","a":"1.0.0"}}';
    const m = ok(text, "package.json");
    expect(m.packages.map((p) => p.name).sort()).toEqual(["__proto__", "a", "constructor"].sort());
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });
  it("lists a package once even when it is in both groups", () => {
    const m = ok(JSON.stringify({ dependencies: { a: "^1" }, devDependencies: { a: "^2" } }), "package.json", true);
    expect(m.packages).toHaveLength(1);
    expect(m.packages[0]?.kind).toBe("runtime");
  });
});

describe("properties", () => {
  const names = ["package.json", "package-lock.json", "requirements.txt", "pyproject.toml", undefined] as const;
  it("P7: no string makes a parser throw, and the result never exceeds the cap", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 3000 }), fc.constantFrom(...names), (text, filename) => {
        const r = parseManifest(text, filename ? { filename } : {});
        if (r.ok) expect(r.value.packages.length).toBeLessThanOrEqual(MAX_PACKAGES);
      }),
      { numRuns: 300 },
    );
  });
  it("P7: structured-looking junk does not throw either", () => {
    const piece = fc.constantFrom("[", "]", "{", "}", '"', "'", "=", ",", "\\", "\n", "#", "@", ";", "==", "git+", "[project]", "dependencies", "[tool.poetry.dependencies]", "a", "1.0");
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 400 }), fc.constantFrom(...names), (parts, filename) => {
        parseManifest(parts.join(""), filename ? { filename } : {});
      }),
      { numRuns: 300 },
    );
  });
  it("P7: hostile inputs finish fast", () => {
    const hostile = [
      "a".repeat(150_000),
      "[".repeat(100_000),
      '"'.repeat(100_000),
      "a=".repeat(50_000),
      ("a" + "-".repeat(50) + "\n").repeat(3000),
      "a==1." + "1.".repeat(50_000),
      "x = [" + '"a",'.repeat(30_000),
      "[tool.poetry.dependencies]\n" + "a = { ".repeat(20_000),
    ];
    for (const text of hostile) {
      for (const filename of names) {
        const start = performance.now();
        parseManifest(text, filename ? { filename } : {});
        expect(performance.now() - start).toBeLessThan(1500);
      }
    }
  });
  it("P5: a private or local package never has an installed version", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.string({ maxLength: 20 }), fc.string({ maxLength: 40 })), { maxLength: 20 }), (entries) => {
        const text = JSON.stringify({ dependencies: Object.fromEntries(entries.map(([k, v]) => [k, v])) });
        const r = parseManifest(text, { filename: "package.json" });
        if (r.ok) for (const p of r.value.packages) if (p.privateOrLocal) expect(p.installed).toBeNull();
      }),
    );
  });
  it("P8: hostile key names never change Object.prototype", () => {
    fc.assert(
      fc.property(fc.constantFrom("__proto__", "constructor", "prototype", "toString", "a"), (key) => {
        parseManifest(`{"dependencies":{"${key}":"^1.0.0"},"devDependencies":{"${key}":"^1"}}`, { filename: "package.json" });
        parseManifest(`${key}==1.0\n`, { filename: "requirements.txt" });
        parseManifest(`[tool.poetry.dependencies]\n${key} = "^1"\n`, { filename: "pyproject.toml" });
        expect(Object.keys(Object.prototype)).toEqual([]);
        expect(({} as Record<string, unknown>)["installed"]).toBeUndefined();
      }),
    );
  });
});
