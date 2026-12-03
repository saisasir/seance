// Code study, part 1: which files exist, which of them may be read, and which are entry points.
// Pure logic: no network and no file access. See .kiro/specs/code-study.

import { packageJsonSchema, rootWorkspacesSchema } from "./schemas";

export const CODE_STUDY_FILE_BYTES = 40 * 1024;
export const CODE_STUDY_CONCURRENCY = 6;

// ---- Modes. Each one is a bounded budget: files, bytes, time and workspace manifests. ----

export const STUDY_MODES = ["standard", "deep", "extensive"] as const;
export type StudyMode = (typeof STUDY_MODES)[number];

export type ModeLimits = {
  maxFiles: number;
  /** Total bytes of file text. A read is not started when it could pass this. */
  byteBudget: number;
  /** Workspace package manifests read (they count toward maxFiles). */
  memberManifests: number;
  maxSymbols: number;
  /** After this long no new file read starts. Files not read say so. */
  timeMs: number;
  inferred: number;
  bootstrap: number;
  api: number;
  data: number;
  tests: number;
};

export const MODE_LIMITS: Record<StudyMode, ModeLimits> = {
  standard: { maxFiles: 12, byteBudget: 12 * CODE_STUDY_FILE_BYTES, memberManifests: 3, maxSymbols: 60, timeMs: 25_000, inferred: 4, bootstrap: 1, api: 1, data: 1, tests: 1 },
  deep: { maxFiles: 30, byteBudget: 900 * 1024, memberManifests: 6, maxSymbols: 100, timeMs: 45_000, inferred: 8, bootstrap: 3, api: 3, data: 3, tests: 2 },
  extensive: { maxFiles: 50, byteBudget: 1536 * 1024, memberManifests: 12, maxSymbols: 150, timeMs: 70_000, inferred: 12, bootstrap: 5, api: 5, data: 5, tests: 3 },
};

export const MODE_LABEL: Record<StudyMode, string> = { standard: "Standard", deep: "Deep", extensive: "Extensive" };

/** The largest number of files any mode reads. */
export const CODE_STUDY_MAX_FILES_ANY_MODE = MODE_LIMITS.extensive.maxFiles;
/** Kept for the Standard mode, which is the default. */
export const CODE_STUDY_MAX_FILES = MODE_LIMITS.standard.maxFiles;

const MAX_PATH_LENGTH = 400;
const MAX_DECLARED_LEAVES = 50;
const MAX_DEPENDENCIES = 200;
const MAX_GLOB_LENGTH = 200;
const MAX_PATTERNS = 100;
const MAX_DIRS_CHECKED = 2_000;
const SOURCE_FOLDERS = new Set(["src", "lib", "app", "pages", "server", "core", "internal", "pkg", "cmd", "packages", "apps", "services", "crates"]);

export type TreeFile = { path: string; size: number | null };
export type RawTreeEntry = { path: string; type: string; size?: number | undefined };

function hasControlCharacter(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** A path from the repository or from a manifest that is safe to request and to show. Null when it is not. */
export function safeRepoPath(raw: string): string | null {
  const p = raw.startsWith("./") ? raw.slice(2) : raw;
  if (p === "" || p.length > MAX_PATH_LENGTH || p.startsWith("/") || p.includes("\\")) return null;
  if (hasControlCharacter(p)) return null;
  if (p.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) return null;
  return p;
}

/** Keeps the files (blobs) with a safe path. Folders, submodules and unsafe paths are counted, never read. */
export function treeFiles(entries: readonly RawTreeEntry[]): { files: TreeFile[]; invalidPaths: number } {
  const files: TreeFile[] = [];
  let invalidPaths = 0;
  for (const entry of entries) {
    if (entry.type !== "blob") continue;
    const path = safeRepoPath(entry.path);
    if (path === null || path !== entry.path) {
      invalidPaths += 1;
      continue;
    }
    files.push({ path, size: typeof entry.size === "number" ? entry.size : null });
  }
  return { files, invalidPaths };
}

const extOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};
const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const topFolder = (path: string): string => (path.includes("/") ? (path.split("/")[0] ?? "") : "");
const depthOf = (path: string): number => path.split("/").length;
const byPath = (a: { path: string }, b: { path: string }): number => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
const bySizeDesc = (a: TreeFile, b: TreeFile): number => (b.size ?? 0) - (a.size ?? 0) || byPath(a, b);
const byDepthThenPath = (a: TreeFile, b: TreeFile): number => depthOf(a.path) - depthOf(b.path) || byPath(a, b);

// ---- Exclusions: files that are never read. ----

export type Exclusion = "secret" | "lockfile" | "minified" | "vendored" | "generated" | "binary";

export const EXCLUSION_TEXT: Record<Exclusion, string> = {
  secret: "looks like a secret or key file",
  lockfile: "lockfile",
  minified: "minified file or source map",
  vendored: "vendored dependency folder",
  generated: "generated output folder",
  binary: "binary or image file",
};

const SECRET_NAME = /^(\.env(\..*)?|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|\.npmrc|\.pypirc|\.netrc|credentials(\..*)?|.*\.(pem|key|p12|pfx|jks|keystore|kdbx))$/i;
const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "gemfile.lock",
  "poetry.lock",
  "pipfile.lock",
  "uv.lock",
  "composer.lock",
  "go.sum",
  "podfile.lock",
]);
const VENDORED_FOLDERS = new Set(["node_modules", "vendor", "third_party", "third-party", "bower_components", ".yarn", "pods"]);
const GENERATED_FOLDERS = new Set(["dist", "build", "out", "coverage", ".next", ".turbo", ".nuxt", "target", "__pycache__"]);
const BINARY_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "svg", "pdf", "zip", "gz", "tgz", "tar", "woff", "woff2", "ttf", "otf", "eot",
  "mp3", "mp4", "mov", "wav", "wasm", "exe", "dll", "so", "dylib", "bin", "class", "jar", "pyc",
]);

/** Why a file must not be read, or null when it may be read. Checked on the path only. */
export function exclusionOf(path: string): Exclusion | null {
  const segments = path.split("/");
  const name = nameOf(path);
  const lower = name.toLowerCase();
  if (SECRET_NAME.test(name)) return "secret";
  if (LOCKFILES.has(lower)) return "lockfile";
  if (/\.min\.(js|mjs|cjs|css)$/.test(lower) || lower.endsWith(".map")) return "minified";
  const folders = segments.slice(0, -1).map((s) => s.toLowerCase());
  if (folders.some((f) => VENDORED_FOLDERS.has(f))) return "vendored";
  if (folders.some((f) => GENERATED_FOLDERS.has(f))) return "generated";
  if (BINARY_EXTENSIONS.has(extOf(lower))) return "binary";
  return null;
}

// ---- Languages and well-known file names. ----

const LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  js: "JavaScript",
  jsx: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  py: "Python",
  go: "Go",
  rs: "Rust",
  rb: "Ruby",
  java: "Java",
  kt: "Kotlin",
  cs: "C#",
  php: "PHP",
  swift: "Swift",
  c: "C",
  h: "C",
  cc: "C++",
  cpp: "C++",
  hpp: "C++",
};

/** The language a source file is written in, or null for anything else (documents, data, configuration). */
export function languageOf(path: string): string | null {
  return LANGUAGES[extOf(nameOf(path))] ?? null;
}

/** Code files, plus the schema and migration formats that describe data. */
const isReadableSource = (path: string): boolean => languageOf(path) !== null || ["sql", "prisma"].includes(extOf(nameOf(path)));

export function isTestFile(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    /(^|\/)(__tests__|tests?|spec)\//.test(lower) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(lower) ||
    /(^|\/)test_[^/]*\.py$/.test(lower) ||
    /_test\.(go|py)$/.test(lower)
  );
}

export function isCiFile(path: string): boolean {
  return (
    path.startsWith(".github/workflows/") ||
    path.startsWith(".circleci/") ||
    path === ".gitlab-ci.yml" ||
    path === ".travis.yml" ||
    path === "azure-pipelines.yml" ||
    path.toLowerCase() === "jenkinsfile"
  );
}

const MANIFESTS = [
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "setup.py",
  "go.mod",
  "cargo.toml",
  "gemfile",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "composer.json",
];
const README_NAMES = ["readme.md", "readme.rst", "readme.txt", "readme.markdown", "readme"];
const LICENSE_NAMES = ["license", "license.md", "license.txt", "licence", "licence.md", "copying"];
const CONFIG_NAMES = ["tsconfig.json", "next.config.js", "next.config.mjs", "next.config.ts", "vite.config.ts", "vite.config.js", "vite.config.mjs"];

/** True for a root-level license file. Names are compared in lower case. */
export function isLicenseFile(path: string): boolean {
  return !path.includes("/") && LICENSE_NAMES.includes(path.toLowerCase());
}

// ---- Folder map. ----

export type FolderMap = {
  topLevel: { name: string; kind: "folder" | "file"; files: number }[];
  /** Code files by language (only files that may be read), most files first. */
  languages: { language: string; files: number }[];
  testFiles: number;
  ciFiles: string[];
  licenseFiles: string[];
  manifests: string[];
};

export function folderMap(files: readonly TreeFile[]): FolderMap {
  const top = new Map<string, { kind: "folder" | "file"; files: number }>();
  for (const file of files) {
    const name = file.path.split("/")[0] ?? file.path;
    const isFile = !file.path.includes("/");
    const current = top.get(name) ?? { kind: isFile ? "file" : "folder", files: 0 };
    if (!isFile) current.kind = "folder";
    current.files += 1;
    top.set(name, current);
  }
  const topLevel = [...top.entries()]
    .map(([name, v]) => ({ name, kind: v.kind, files: v.files }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, 40);

  const counts = new Map<string, number>();
  for (const file of files) {
    const language = languageOf(file.path);
    if (language === null || exclusionOf(file.path) !== null) continue;
    counts.set(language, (counts.get(language) ?? 0) + 1);
  }
  const languages = [...counts.entries()]
    .map(([language, n]) => ({ language, files: n }))
    .sort((a, b) => b.files - a.files || (a.language < b.language ? -1 : 1))
    .slice(0, 8);

  const rootNames = files.filter((f) => !f.path.includes("/")).map((f) => f.path);
  const lowerRoot = (names: readonly string[]) => rootNames.filter((p) => names.includes(p.toLowerCase())).sort();

  return {
    topLevel,
    languages,
    testFiles: files.filter((f) => isTestFile(f.path)).length,
    ciFiles: files.filter((f) => isCiFile(f.path)).map((f) => f.path).sort().slice(0, 10),
    licenseFiles: lowerRoot(LICENSE_NAMES),
    manifests: lowerRoot(MANIFESTS),
  };
}

// ---- Architecture overview: roles read from folder names. Approximate, and labelled so. ----

export type Layer = { role: string; folders: string[]; files: number };

const LAYER_ROLES: [RegExp, string][] = [
  [/^(api|routes?|controllers?|handlers?|endpoints?)$/, "HTTP and API layer"],
  [/^(components?|ui|views?|pages|app|screens|templates)$/, "User interface"],
  [/^(lib|libs|utils?|core|services?|domain|internal|pkg)$/, "Application logic"],
  [/^(db|database|models?|schemas?|migrations?|prisma|repositor(y|ies)|dao)$/, "Data access"],
  [/^(tests?|__tests__|spec|e2e|cypress)$/, "Tests"],
  [/^(scripts?|tools?|bin|cmd)$/, "Scripts and commands"],
  [/^(docs?|documentation)$/, "Documentation"],
  [/^(config|configs?|\.github|\.circleci|infra|deploy|docker)$/, "Configuration, CI and deployment"],
];

/** Groups files by the role their folder name suggests (looking at the first four folders). Folder names are a hint, not proof. */
export function layersOf(files: readonly TreeFile[]): Layer[] {
  const roles = new Map<string, { files: number; folders: Map<string, number> }>();
  for (const file of files) {
    if (exclusionOf(file.path) !== null) continue;
    const folders = file.path.split("/").slice(0, -1).slice(0, 4);
    for (let i = 0; i < folders.length; i++) {
      const name = (folders[i] ?? "").toLowerCase();
      const role = LAYER_ROLES.find(([pattern]) => pattern.test(name))?.[1];
      if (role === undefined) continue;
      const entry = roles.get(role) ?? { files: 0, folders: new Map<string, number>() };
      entry.files += 1;
      const folder = folders.slice(0, i + 1).join("/");
      entry.folders.set(folder, (entry.folders.get(folder) ?? 0) + 1);
      roles.set(role, entry);
      break;
    }
  }
  return [...roles.entries()]
    .map(([role, v]) => ({
      role,
      files: v.files,
      folders: [...v.folders.entries()]
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 4)
        .map(([folder]) => folder),
    }))
    .sort((a, b) => b.files - a.files || (a.role < b.role ? -1 : 1))
    .slice(0, 8);
}

// ---- Workspaces and monorepos. ----

/** One segment with `*` wildcards. Two pointers, no regular expression, so a long pattern cannot be slow. */
function segmentMatches(pattern: string, segment: string): boolean {
  let p = 0;
  let s = 0;
  let star = -1;
  let mark = 0;
  while (s < segment.length) {
    if (p < pattern.length && pattern[p] === "*") {
      star = p;
      mark = s;
      p += 1;
    } else if (p < pattern.length && pattern[p] === segment[s]) {
      p += 1;
      s += 1;
    } else if (star !== -1) {
      p = star + 1;
      mark += 1;
      s = mark;
    } else return false;
  }
  while (p < pattern.length && pattern[p] === "*") p += 1;
  return p === pattern.length;
}

/** A workspace glob: `*` inside a segment, `**` for any number of segments. Matches a whole path. */
export function globMatch(pattern: string, path: string): boolean {
  const pp = pattern.split("/");
  const ps = path.split("/");
  const memo = new Map<number, boolean>();
  const go = (i: number, j: number): boolean => {
    const key = i * (ps.length + 1) + j;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let result: boolean;
    if (i === pp.length) result = j === ps.length;
    else if (pp[i] === "**") result = go(i + 1, j) || (j < ps.length && go(i, j + 1));
    else result = j < ps.length && segmentMatches(pp[i] ?? "", ps[j] ?? "") && go(i + 1, j + 1);
    memo.set(key, result);
    return result;
  };
  return go(0, 0);
}

/** Removes a YAML comment: a "#" at the start of the line or after a space or tab. A plain scan, no regular expression. */
function stripYamlComment(raw: string): string {
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "#" && (i === 0 || raw[i - 1] === " " || raw[i - 1] === "\t")) return raw.slice(0, i);
  }
  return raw;
}

/** The package globs under `packages:` in a pnpm-workspace.yaml. A line reader, not a YAML parser. */
export function pnpmWorkspacePatterns(text: string): string[] {
  const out: string[] = [];
  let inList = false;
  for (const raw of text.split(/\r?\n/).slice(0, 500)) {
    const line = stripYamlComment(raw);
    if (/^packages\s*:\s*$/.test(line)) {
      inList = true;
      continue;
    }
    if (!inList) continue;
    const trimmedStart = line.trimStart();
    if (trimmedStart.startsWith("-") && trimmedStart.length < line.length && trimmedStart.slice(1).trim() !== "") {
      out.push(trimmedStart.slice(1).trim().replace(/^["']|["']$/g, ""));
      if (out.length >= MAX_PATTERNS) break;
      continue;
    }
    if (line.trim() !== "" && !/^\s/.test(line)) inList = false;
  }
  return out;
}

export type Workspaces = {
  /** Package directories whose manifest will be read, at most `limit`, in path order. */
  dirs: string[];
  /** Every package directory the globs matched. */
  total: number;
  patterns: number;
  /** Why the root package.json workspaces could not be read, or null. */
  error: string | null;
  /** package.json files beyond the check limit, which were not matched. */
  unchecked: number;
};

/**
 * The workspace packages of a monorepo: directories that hold a package.json and match a glob from the root
 * package.json `workspaces` field or from pnpm-workspace.yaml. A glob that starts with ! excludes. Nothing here reads a file.
 */
export function discoverWorkspaces(input: { files: readonly TreeFile[]; rootText: string | null; pnpmText: string | null; limit: number }): Workspaces {
  const raw: unknown[] = [];
  let rootError: string | null = null;
  if (input.rootText !== null) {
    let json: unknown;
    try {
      json = JSON.parse(input.rootText);
    } catch {
      json = undefined;
      rootError = "package.json is not valid JSON";
    }
    if (rootError === null) {
      const parsed = rootWorkspacesSchema.safeParse(json);
      if (!parsed.success) {
        rootError = "the workspaces field has an unexpected shape";
      } else {
        const ws = parsed.data.workspaces;
        const list: unknown[] = Array.isArray(ws) ? ws : (ws?.packages ?? []);
        raw.push(...list.slice(0, MAX_PATTERNS));
      }
    }
  }
  if (input.pnpmText !== null) raw.push(...pnpmWorkspacePatterns(input.pnpmText));

  const includes: string[] = [];
  const excludes: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.length === 0 || item.length > MAX_GLOB_LENGTH) continue;
    const negated = item.startsWith("!");
    const cleaned = (negated ? item.slice(1) : item).replace(/^\.\//, "").replace(/\/+$/, "");
    if (cleaned === "" || cleaned.startsWith("/") || cleaned.includes("\\") || cleaned.split("/").includes("..")) continue;
    (negated ? excludes : includes).push(cleaned);
  }
  if (includes.length === 0) return { dirs: [], total: 0, patterns: 0, error: rootError, unchecked: 0 };

  const matched: string[] = [];
  const candidates = input.files.filter((f) => f.path.endsWith("/package.json") && exclusionOf(f.path) === null);
  const considered = candidates.slice(0, MAX_DIRS_CHECKED);
  for (const file of considered) {
    const dir = file.path.slice(0, -"/package.json".length);
    if (dir === "") continue;
    if (includes.some((g) => globMatch(g, dir)) && !excludes.some((g) => globMatch(g, dir))) matched.push(dir);
  }
  matched.sort();
  return { dirs: matched.slice(0, Math.max(0, input.limit)), total: matched.length, patterns: includes.length, error: rootError, unchecked: candidates.length - considered.length };
}

// ---- Manifest: package.json. ----

export type EntryConfidence = "confirmed" | "inferred" | "uncertain";

/** A file that may be an entry point, with where it came from and why it is not certain (if it is not). `package` is the workspace directory, and is absent for the root. */
export type EntryPoint = { path: string; source: string; confidence: EntryConfidence; reason: string | null; package?: string };

export type Dependency = { name: string; range: string; dev: boolean };

export type ManifestRead =
  | { ok: true; packageName: string | null; declared: EntryPoint[]; rejected: number; dependencies: Dependency[]; dependencyCount: number }
  | { ok: false; reason: string };

function collectExportLeaves(value: unknown, depth: number, out: string[]): void {
  if (out.length >= MAX_DECLARED_LEAVES || depth > 6) return;
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) collectExportLeaves(v, depth + 1, out);
  else if (value !== null && typeof value === "object") for (const v of Object.values(value)) collectExportLeaves(v, depth + 1, out);
}

/**
 * Reads the entry points and dependencies a package.json declares. Each declared path is checked against the file list:
 * a path that is in the list is "confirmed", and one that is not is "uncertain". Type declarations (.d.ts) are not entry
 * points. Unsafe or non-string values are counted in `rejected`, never used. For a workspace package, `baseDir` is its
 * directory: declared paths are joined to it, and each entry says which package it belongs to.
 */
export function readPackageManifest(text: string, treePaths: ReadonlySet<string>, baseDir = ""): ManifestRead {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not valid JSON" };
  }
  const parsed = packageJsonSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "not a JSON object" };
  const pkg = parsed.data;

  const raw: [string, unknown][] = [];
  if (pkg.main !== undefined) raw.push(["main", pkg.main]);
  if (pkg.module !== undefined) raw.push(["module", pkg.module]);
  const bin = pkg.bin;
  if (typeof bin === "string") raw.push(["bin", bin]);
  else if (bin !== null && typeof bin === "object" && !Array.isArray(bin)) {
    for (const [name, target] of Object.entries(bin)) raw.push([`bin ${name}`, target]);
  }
  const leaves: string[] = [];
  collectExportLeaves(pkg.exports, 0, leaves);
  for (const leaf of leaves) raw.push(["exports", leaf]);

  let rejected = 0;
  const seen = new Set<string>();
  const declared: EntryPoint[] = [];
  for (const [source, value] of raw) {
    if (typeof value !== "string") {
      rejected += 1;
      continue;
    }
    if (/\.d\.[cm]?ts$/.test(value)) continue;
    const relative = safeRepoPath(value);
    const path = relative === null ? null : safeRepoPath(baseDir === "" ? relative : `${baseDir}/${relative}`);
    if (path === null) {
      rejected += 1;
      continue;
    }
    if (seen.has(path)) continue;
    seen.add(path);
    const owner = baseDir === "" ? {} : { package: baseDir };
    declared.push(
      treePaths.has(path)
        ? { path, source, confidence: "confirmed", reason: null, ...owner }
        : { path, source, confidence: "uncertain", reason: "declared in package.json but not in the file list", ...owner },
    );
  }

  const dependencies: Dependency[] = [];
  const names = new Set<string>();
  for (const [key, dev] of [
    ["dependencies", false],
    ["devDependencies", true],
  ] as const) {
    const record = pkg[key];
    if (record === null || typeof record !== "object" || Array.isArray(record)) continue;
    for (const [name, range] of Object.entries(record)) {
      if (typeof range !== "string" || names.has(name)) continue;
      names.add(name);
      dependencies.push({ name: name.slice(0, 214), range: range.slice(0, 100), dev });
    }
  }
  dependencies.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  return {
    ok: true,
    packageName: typeof pkg.name === "string" ? pkg.name.slice(0, 214) : null,
    declared,
    rejected,
    dependencies: dependencies.slice(0, MAX_DEPENDENCIES),
    dependencyCount: dependencies.length,
  };
}

// ---- Entry points found from file names. ----

/** Framework and tool conventions. A match is "inferred": the convention says so, nothing in the file proves it. A `pkg` group is the workspace directory. */
const INFERRED_RULES: { pattern: RegExp; why: string }[] = [
  { pattern: /^(?<pkg>(?:apps|packages|services)\/[^/]+)?\/?(src\/)?app\/(.*\/)?(route|page)\.(tsx?|jsx?)$/, why: "Next.js app router file (by convention)" },
  { pattern: /^cmd\/[^/]+\/main\.go$/, why: "Go command with a main package (by convention)" },
  { pattern: /^src\/main\.rs$|^src\/bin\/[^/]+\.rs$/, why: "Rust binary target (by convention)" },
  { pattern: /^(main|app|manage|__main__)\.py$/, why: "Python top-level script (by convention)" },
];
/** An index file is not an entry point unless a manifest says so. Listed as uncertain, never assumed. */
const INDEX_FILE = /^(src\/)?index\.(tsx?|jsx?|mjs|cjs|py)$/;

/**
 * All entry points: the declared ones first (in declaration order), then inferred and uncertain ones by path.
 * `packageDirs` are the workspace directories: an index file at the top of one of them is listed as uncertain too.
 */
export function entryPointsOf(files: readonly TreeFile[], declared: readonly EntryPoint[], packageDirs: readonly string[] = []): EntryPoint[] {
  const out: EntryPoint[] = [];
  const seen = new Set<string>();
  const add = (entry: EntryPoint): void => {
    if (seen.has(entry.path)) return;
    seen.add(entry.path);
    out.push(entry);
  };
  for (const entry of declared) add(entry);
  const roots = ["", ...packageDirs];
  for (const file of [...files].sort(byPath)) {
    let matched = false;
    for (const rule of INFERRED_RULES) {
      const m = rule.pattern.exec(file.path);
      if (!m) continue;
      const pkg = m.groups?.pkg;
      add({ path: file.path, source: "convention", confidence: "inferred", reason: rule.why, ...(pkg ? { package: pkg } : {}) });
      matched = true;
      break;
    }
    if (matched) continue;
    for (const dir of roots) {
      const rest = dir === "" ? file.path : file.path.startsWith(`${dir}/`) ? file.path.slice(dir.length + 1) : null;
      if (rest !== null && INDEX_FILE.test(rest)) {
        add({
          path: file.path,
          source: "index file name",
          confidence: "uncertain",
          reason: "index file with no manifest reference, so it is not a confirmed entry point",
          ...(dir === "" ? {} : { package: dir }),
        });
        break;
      }
    }
  }
  return out;
}

// ---- Choosing the files to read. ----

export type Tier = "metadata" | "entry" | "inferred" | "bootstrap" | "api" | "data" | "core" | "config" | "test";
export type Choice = { path: string; tier: Tier; why: string };
/** An entry point that will not be read, with the reason. */
export type Unread = { path: string; why: string };

export type ChooseOptions = { mode?: StudyMode; /** Workspace package directories whose manifests were requested. */ members?: readonly string[] };

const BOOTSTRAP = /(^|\/)(layout|server|main|app|bootstrap|_app|wsgi|asgi)\.(tsx?|jsx?|mjs|cjs|py|go|rs)$/;
const API = /(^|\/)(api|routes?|controllers?|handlers?|endpoints?)\//i;
const DATA = /(^|\/)(db|database|models?|schema|schemas|migrations?|prisma|repositor(y|ies)|dao)(\/|\.)/i;

/** Confirmed entry points of each package in turn, so one package cannot use the whole budget. */
function interleaveByPackage(entries: readonly EntryPoint[]): EntryPoint[] {
  const groups = new Map<string, EntryPoint[]>();
  for (const e of entries) {
    const key = e.package ?? "";
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const lists = [...groups.values()];
  const out: EntryPoint[] = [];
  for (let round = 0; lists.some((l) => round < l.length); round++) {
    for (const list of lists) {
      const entry = list[round];
      if (entry) out.push(entry);
    }
  }
  return out;
}

/**
 * Chooses the files to read, in this order: metadata (README, license, root manifests, workspace manifests), confirmed
 * entry points (one package after another), inferred entry points, bootstrap files, API routes, data access files, the
 * largest code files in source folders, one configuration file and the representative tests. Entry points come before
 * size. Every entry point that is not chosen is returned in `unread` with the reason.
 */
export function chooseFiles(files: readonly TreeFile[], entries: readonly EntryPoint[], options: ChooseOptions = {}): { choices: Choice[]; unread: Unread[] } {
  const limits = MODE_LIMITS[options.mode ?? "standard"];
  const maxFiles = limits.maxFiles;
  const inspectable = files.filter((f) => exclusionOf(f.path) === null);
  const known = new Map(inspectable.map((f) => [f.path, f] as const));
  const rootByName = new Map<string, string>();
  for (const f of inspectable) if (!f.path.includes("/")) rootByName.set(f.path.toLowerCase(), f.path);
  const firstRoot = (names: readonly string[]): string | undefined => {
    for (const name of names) {
      const path = rootByName.get(name);
      if (path !== undefined) return path;
    }
    return undefined;
  };

  const choices: Choice[] = [];
  const taken = new Set<string>();
  const add = (path: string | undefined, tier: Tier, why: string, limit = maxFiles): void => {
    if (path === undefined || taken.has(path) || choices.length >= limit) return;
    taken.add(path);
    choices.push({ path, tier, why });
  };

  // Room kept for one configuration file and the representative tests, when the repository has them.
  const config = firstRoot(CONFIG_NAMES);
  const tests = inspectable.filter((f) => isTestFile(f.path)).sort(bySizeDesc).slice(0, limits.tests);
  const reserved = (config !== undefined ? 1 : 0) + tests.length;
  const coreLimit = maxFiles - reserved;

  // 1. Metadata.
  add(firstRoot(README_NAMES), "metadata", "README");
  add(firstRoot(LICENSE_NAMES), "metadata", "license file");
  add(rootByName.get("package.json"), "metadata", "root package.json");
  add(rootByName.get("pnpm-workspace.yaml"), "metadata", "workspace file");
  add(firstRoot(MANIFESTS.filter((m) => m !== "package.json")), "metadata", "root manifest");
  for (const dir of options.members ?? []) {
    const path = `${dir}/package.json`;
    add(known.has(path) ? path : undefined, "metadata", "workspace package manifest");
  }

  // 2. Confirmed entry points, one package after another.
  for (const entry of interleaveByPackage(entries.filter((e) => e.confidence === "confirmed" && known.has(e.path)))) {
    add(entry.path, "entry", `declared in ${entry.package ? `${entry.package}/` : ""}package.json (${entry.source})`);
  }

  // 3. Inferred entry points, by path.
  const inferred = entries
    .filter((e) => e.confidence === "inferred" && known.has(e.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .slice(0, limits.inferred);
  for (const e of inferred) add(e.path, "inferred", e.reason ?? "convention");

  // 4. Bootstrap files, API routes and data access files, a few of each, nearest the top first.
  const readable = inspectable.filter((f) => isReadableSource(f.path) && !isTestFile(f.path)).sort(byDepthThenPath);
  const pickTier = (pattern: RegExp, cap: number, tier: Tier, why: string): void => {
    let added = 0;
    for (const f of readable) {
      if (added >= cap || choices.length >= coreLimit) break;
      if (taken.has(f.path) || !pattern.test(f.path)) continue;
      add(f.path, tier, why, coreLimit);
      added += 1;
    }
  };
  pickTier(BOOTSTRAP, limits.bootstrap, "bootstrap", "application bootstrap file (by name)");
  pickTier(API, limits.api, "api", "API route or handler (by folder name)");
  pickTier(DATA, limits.data, "data", "data access or schema file (by name)");

  // 5. The largest code files in source folders, outside the room kept above.
  const core = inspectable.filter((f) => languageOf(f.path) !== null && SOURCE_FOLDERS.has(topFolder(f.path)) && !isTestFile(f.path)).sort(bySizeDesc);
  for (const f of core) {
    if (choices.length >= coreLimit) break;
    add(f.path, "core", "large code file in a source folder", coreLimit);
  }

  add(config, "config", "build or framework configuration");
  for (const t of tests) add(t.path, "test", "representative test file");

  const unread: Unread[] = [];
  for (const entry of entries) {
    if (taken.has(entry.path)) continue;
    unread.push({ path: entry.path, why: unreadReason(entry, known, files) });
  }
  return { choices, unread };
}

function unreadReason(entry: EntryPoint, known: ReadonlyMap<string, TreeFile>, files: readonly TreeFile[]): string {
  const exclusion = exclusionOf(entry.path);
  if (exclusion !== null) return `not read: ${EXCLUSION_TEXT[exclusion]}`;
  if (!known.has(entry.path)) {
    return entry.reason ?? (files.some((f) => f.path === entry.path) ? "not read" : "not in the file list");
  }
  if (entry.confidence === "uncertain") return "not read: uncertain entry point, and the file limit was reached";
  return "not read: the file limit for this report was reached";
}
