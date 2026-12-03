// Code study (.kiro/specs/code-study): plans which files to read, and builds the report from what was read.
// Pure logic. The server service (src/server/codeStudyService.ts) does the GitHub calls and passes the answers in.

import { z } from "zod";
import {
  CODE_STUDY_MAX_FILES_ANY_MODE,
  EXCLUSION_TEXT,
  MODE_LIMITS,
  STUDY_MODES,
  chooseFiles,
  entryPointsOf,
  exclusionOf,
  folderMap,
  isLicenseFile,
  layersOf,
  readPackageManifest,
  treeFiles,
  type Choice,
  type Dependency,
  type EntryPoint,
  type Exclusion,
  type FolderMap,
  type Layer,
  type ManifestRead,
  type RawTreeEntry,
  type StudyMode,
  type TreeFile,
  type Unread,
} from "./codeStudyPaths";
import { countLines, isBinaryText, licenseIdentifier, redactLine, symbolsOf } from "./codeStudyText";
import { repoFullName } from "./schemas";

const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();
const text = (max: number) => z.string().max(max);

/** At most this many entry points are listed. The rest are counted in a note, never dropped without saying so. */
export const MAX_LISTED_ENTRY_POINTS = 200;
const MAX_LISTED_NOT_READ = 200;
const MAX_LISTED_PACKAGES = 100;

const entrySchema = z.object({
  path: text(400),
  source: text(200),
  confidence: z.enum(["confirmed", "inferred", "uncertain"]),
  read: z.boolean(),
  reason: text(200).nullable(),
  package: text(400).nullable(),
});
const fileSchema = z.object({
  path: text(400),
  tier: z.enum(["metadata", "entry", "inferred", "bootstrap", "api", "data", "core", "config", "test"]),
  why: text(200),
  lines: count,
  bytes: count,
  state: z.enum(["read", "partial"]),
});
const notReadSchema = z.object({ path: text(400), kind: z.enum(["entry point", "selected file"]), why: text(200) });
const symbolSchema = z.object({
  path: text(400),
  line: z.number().int().positive(),
  kind: z.enum(["function", "class", "value", "type"]),
  name: text(200),
  quote: text(200),
});
const dependencySchema = z.object({ name: text(214), range: text(100), dev: z.boolean() });
const packageSchema = z.object({
  dir: text(400),
  name: text(214).nullable(),
  manifestRead: z.boolean(),
  entryPoints: count,
  dependencies: count.nullable(),
});

/** The stored and downloadable result. Every field is built by code from what was read. */
export const codeStudyReportSchema = z.object({
  schemaVersion: z.literal(1),
  owner: text(100),
  repo: text(100),
  branch: text(255),
  fullName: repoFullName,
  generatedAt: isoDate,
  status: z.enum(["ok", "unavailable"]),
  /** False when GitHub left part of the study unanswered, or the time limit stopped it. Only complete studies are cached. */
  complete: z.boolean(),
  mode: z.enum(STUDY_MODES),
  coverage: z.object({
    discovered: count,
    excluded: count,
    inspectable: count,
    selected: count,
    read: count,
    partial: count,
    notSelected: count,
    treeTruncated: z.boolean(),
    invalidPaths: count,
    bytesRead: count,
    maxFiles: count,
    byteBudget: count,
    skippedByBudget: count,
    skippedByTime: count,
  }),
  folders: z.object({
    topLevel: z.array(z.object({ name: text(200), kind: z.enum(["folder", "file"]), files: count })).max(40),
    languages: z.array(z.object({ language: text(40), files: count })).max(8),
    testFiles: count,
    ciFiles: z.array(text(400)).max(10),
    licenseFiles: z.array(text(400)).max(5),
    manifests: z.array(text(400)).max(12),
  }),
  /** Roles read from folder names. Approximate. */
  layers: z.array(z.object({ role: text(60), folders: z.array(text(400)).max(4), files: count })).max(8),
  /** The root package and the workspace packages whose manifests were read. */
  packages: z.array(packageSchema).max(MAX_LISTED_PACKAGES),
  /** Workspace packages the globs matched, including the ones whose manifest was not read. */
  packagesTotal: count,
  stack: z.array(text(200)).max(12),
  license: z.object({ file: text(400), identifier: text(60) }).nullable(),
  entryPoints: z.array(entrySchema).max(MAX_LISTED_ENTRY_POINTS),
  files: z.array(fileSchema).max(CODE_STUDY_MAX_FILES_ANY_MODE),
  notRead: z.array(notReadSchema).max(MAX_LISTED_NOT_READ),
  symbols: z.array(symbolSchema).max(MODE_LIMITS.extensive.maxSymbols),
  dependencies: z.object({ count, items: z.array(dependencySchema).max(200) }),
  excluded: z.array(z.object({ reason: text(120), count })).max(6),
  notes: z.array(text(300)).max(16),
});
export type CodeStudyReport = z.infer<typeof codeStudyReportSchema>;

/** The body of POST /api/report/code/deep. Standard mode has its own route and needs only the URL. */
export const codeDeepRequestSchema = z.object({ url: z.string().max(10_000), mode: z.enum(["deep", "extensive"]) });
export type CodeDeepRequest = z.infer<typeof codeDeepRequestSchema>;

/** The default branch's file list, or the reason there is none. */
export type TreeInput =
  | { status: "ok"; entries: readonly RawTreeEntry[]; truncated: boolean }
  | { status: "unavailable" }
  | { status: "too-large" };

/** The package.json at the root. "too-large" when it is over the 40 KB read limit, so its JSON cannot be trusted. */
export type RootManifest =
  | { status: "ok"; text: string }
  | { status: "absent" }
  | { status: "unavailable" }
  | { status: "too-large" };

/** One file read: its text (up to 40 KB), whether it was cut, and the bytes kept. "skipped" means the read was never started. */
export type ReadOutcome =
  | { status: "ok"; text: string; truncated: boolean; bytes: number }
  | { status: "not-found" }
  | { status: "unavailable" }
  | { status: "skipped"; reason: "byte-budget" | "time-limit" };

/** A workspace package manifest, read by the service before planning. `text` is null when it could not be used. */
export type MemberManifest = { dir: string; text: string | null };

export type PackageInfo = z.infer<typeof packageSchema>;

export type StudyPlan = {
  status: "ok" | "unavailable";
  mode: StudyMode;
  treeTruncated: boolean;
  invalidPaths: number;
  files: TreeFile[];
  folders: FolderMap;
  layers: Layer[];
  entries: EntryPoint[];
  /** Entry points found beyond the listing limit. They were still considered for reading. */
  entriesOmitted: number;
  choices: Choice[];
  unread: Unread[];
  manifest: { packageName: string | null; dependencies: Dependency[]; dependencyCount: number } | null;
  packages: PackageInfo[];
  packagesTotal: number;
  notes: string[];
};

const TREE_UNAVAILABLE = "GitHub did not return the file list, so nothing was studied.";
const TREE_TOO_LARGE = "The file list is larger than Séance reads, so nothing was studied.";

function emptyPlan(mode: StudyMode, note: string): StudyPlan {
  return {
    status: "unavailable",
    mode,
    treeTruncated: false,
    invalidPaths: 0,
    files: [],
    folders: folderMap([]),
    layers: [],
    entries: [],
    entriesOmitted: 0,
    choices: [],
    unread: [],
    manifest: null,
    packages: [],
    packagesTotal: 0,
    notes: [note],
  };
}

/** Decides which files to read, before any file is read. Pure: the server gives it the tree, the root package.json and the workspace manifests. */
export function planStudy(input: {
  tree: TreeInput;
  rootManifest: RootManifest;
  mode?: StudyMode;
  members?: readonly MemberManifest[];
  /** Workspace packages the globs matched in total (the members are the ones whose manifest was requested). */
  workspaceTotal?: number;
  /** Why the workspace globs could not be read (a root package.json problem), or null. */
  workspaceError?: string | null;
  /** package.json files beyond the check limit. */
  workspaceUnchecked?: number;
}): StudyPlan {
  const mode = input.mode ?? "standard";
  if (input.tree.status === "unavailable") return emptyPlan(mode, TREE_UNAVAILABLE);
  if (input.tree.status === "too-large") return emptyPlan(mode, TREE_TOO_LARGE);

  const { files, invalidPaths } = treeFiles(input.tree.entries);
  const treePaths = new Set(files.map((f) => f.path));
  const notes: string[] = [];
  if (input.tree.truncated) notes.push("GitHub truncated the file list, so the counts cover only the files it returned.");
  if (invalidPaths > 0) notes.push(`${invalidPaths} paths in the file list were rejected as unsafe and not read.`);

  const declared: EntryPoint[] = [];
  const packages: PackageInfo[] = [];
  let manifest: StudyPlan["manifest"] = null;
  switch (input.rootManifest.status) {
    case "ok": {
      const read: ManifestRead = readPackageManifest(input.rootManifest.text, treePaths);
      if (read.ok) {
        declared.push(...read.declared);
        manifest = { packageName: read.packageName, dependencies: read.dependencies.map((d) => ({ ...d, range: redactLine(d.range) })), dependencyCount: read.dependencyCount };
        packages.push({ dir: "", name: read.packageName, manifestRead: true, entryPoints: read.declared.length, dependencies: read.dependencyCount });
        if (read.rejected > 0) notes.push(`${read.rejected} values in package.json were rejected as unsafe or unreadable.`);
      } else {
        notes.push(`package.json could not be used (${read.reason}), so its entry points are unknown.`);
      }
      break;
    }
    case "absent":
      notes.push("There is no package.json at the root, so no entry points were declared by a manifest.");
      break;
    case "too-large":
      notes.push("package.json is larger than 40 KB, so its entry points are unknown.");
      break;
    case "unavailable":
      notes.push("package.json could not be read, so its entry points are unknown.");
      break;
  }

  const members = input.members ?? [];
  let unusable = 0;
  for (const member of members) {
    const read = member.text === null ? null : readPackageManifest(member.text, treePaths, member.dir);
    if (read === null || !read.ok) {
      unusable += 1;
      packages.push({ dir: member.dir, name: null, manifestRead: false, entryPoints: 0, dependencies: null });
      continue;
    }
    declared.push(...read.declared);
    packages.push({ dir: member.dir, name: read.packageName, manifestRead: true, entryPoints: read.declared.length, dependencies: read.dependencyCount });
  }
  const packagesTotal = Math.max(input.workspaceTotal ?? 0, members.length);
  if (unusable > 0) notes.push(`${unusable} workspace package manifests could not be read or used, so their entry points are unknown.`);
  if (input.workspaceError) notes.push(`The workspace globs were not read: ${input.workspaceError}.`);
  if ((input.workspaceUnchecked ?? 0) > 0) notes.push(`${input.workspaceUnchecked} package.json files beyond the check limit were not matched against the workspace globs.`);
  if (packagesTotal > members.length) {
    notes.push(`${packagesTotal} workspace packages were found and ${members.length} manifests were requested. The other ${packagesTotal - members.length} were not read.`);
  }

  const allEntries = entryPointsOf(files, declared, members.map((m) => m.dir));
  const { choices, unread } = chooseFiles(files, allEntries, { mode, members: members.filter((m) => m.text !== null).map((m) => m.dir) });
  const entries = allEntries.slice(0, MAX_LISTED_ENTRY_POINTS);
  return {
    status: "ok",
    mode,
    treeTruncated: input.tree.truncated,
    invalidPaths,
    files,
    folders: folderMap(files),
    layers: layersOf(files),
    entries,
    entriesOmitted: allEntries.length - entries.length,
    choices,
    unread,
    manifest,
    packages: packages.slice(0, MAX_LISTED_PACKAGES),
    packagesTotal,
    notes,
  };
}

const FRAMEWORKS: Record<string, string> = {
  next: "Next.js",
  react: "React",
  vue: "Vue",
  svelte: "Svelte",
  express: "Express",
  fastify: "Fastify",
  vite: "Vite",
};

function stackOf(plan: StudyPlan, folders: FolderMap): string[] {
  const lines: string[] = [];
  for (const { language, files } of folders.languages) lines.push(`${language} (${files} code files)`);
  for (const dep of plan.manifest?.dependencies ?? []) {
    const framework = FRAMEWORKS[dep.name];
    if (framework && !dep.dev) lines.push(`${framework} (from package.json)`);
  }
  for (const manifest of folders.manifests) lines.push(`Manifest: ${manifest}`);
  return [...new Set(lines)].slice(0, 12);
}

export type StudyTarget = { owner: string; repo: string; branch: string };

/**
 * Builds the report from the plan and the file reads. A file that was not read says why. Symbols and the license
 * identifier come only from files that were read. `complete` is false when GitHub left part of the study unanswered or
 * the time limit stopped it.
 */
export function finishStudy(input: {
  plan: StudyPlan;
  outcomes: ReadonlyMap<string, ReadOutcome>;
  target: StudyTarget;
  generatedAt: string;
  rootManifestUnavailable: boolean;
}): CodeStudyReport {
  const { plan, outcomes, target } = input;
  const limits = MODE_LIMITS[plan.mode];
  const files: CodeStudyReport["files"] = [];
  const notReadAll: CodeStudyReport["notRead"] = [];
  const symbols: CodeStudyReport["symbols"] = [];
  const entryPaths = new Set(plan.entries.map((e) => e.path));
  let license: CodeStudyReport["license"] = null;
  let bytesRead = 0;
  let unanswered = input.rootManifestUnavailable ? 1 : 0;
  let skippedByBudget = 0;
  let skippedByTime = 0;
  const kindOf = (path: string): "entry point" | "selected file" => (entryPaths.has(path) ? "entry point" : "selected file");

  for (const choice of plan.choices) {
    const outcome = outcomes.get(choice.path);
    if (outcome === undefined) {
      notReadAll.push({ path: choice.path, kind: kindOf(choice.path), why: "not read" });
      continue;
    }
    if (outcome.status === "skipped") {
      if (outcome.reason === "byte-budget") skippedByBudget += 1;
      else skippedByTime += 1;
      notReadAll.push({
        path: choice.path,
        kind: kindOf(choice.path),
        why: outcome.reason === "byte-budget" ? "not read: byte budget reached" : "not read: time limit reached",
      });
      continue;
    }
    if (outcome.status === "unavailable") {
      unanswered += 1;
      notReadAll.push({ path: choice.path, kind: kindOf(choice.path), why: "GitHub did not answer" });
      continue;
    }
    if (outcome.status === "not-found") {
      notReadAll.push({ path: choice.path, kind: kindOf(choice.path), why: "not found on this branch" });
      continue;
    }
    if (isBinaryText(outcome.text)) {
      notReadAll.push({ path: choice.path, kind: kindOf(choice.path), why: "binary content" });
      continue;
    }
    bytesRead += outcome.bytes;
    files.push({
      path: choice.path,
      tier: choice.tier,
      why: choice.why,
      lines: countLines(outcome.text),
      bytes: outcome.bytes,
      state: outcome.truncated ? "partial" : "read",
    });
    for (const s of symbolsOf(choice.path, outcome.text)) {
      if (symbols.length < limits.maxSymbols) symbols.push({ path: choice.path, ...s });
    }
    if (license === null && isLicenseFile(choice.path)) {
      license = { file: choice.path, identifier: licenseIdentifier(outcome.text) };
    }
  }

  for (const entry of plan.unread) notReadAll.push({ path: entry.path, kind: "entry point", why: entry.why });

  const excludedCounts = new Map<Exclusion, number>();
  for (const file of plan.files) {
    const reason = exclusionOf(file.path);
    if (reason !== null) excludedCounts.set(reason, (excludedCounts.get(reason) ?? 0) + 1);
  }
  const excluded = [...excludedCounts.values()].reduce((a, b) => a + b, 0);
  const inspectable = plan.files.length - excluded;
  const read = files.filter((f) => f.state === "read").length;
  const partial = files.filter((f) => f.state === "partial").length;

  const entryPoints = plan.entries.map((e) => ({
    path: e.path,
    source: e.source,
    confidence: e.confidence,
    read: files.some((f) => f.path === e.path),
    reason: e.reason,
    package: e.package ?? null,
  }));

  const notes = [...plan.notes];
  if (plan.entries.length === 0) notes.push("No entry points were found in the file list.");
  if (plan.entriesOmitted > 0) notes.push(`${plan.entriesOmitted} more entry points were found and are not listed. They were still considered for reading.`);
  if (notReadAll.length > MAX_LISTED_NOT_READ) notes.push(`${notReadAll.length - MAX_LISTED_NOT_READ} more files that were not read are not listed.`);
  if (skippedByBudget > 0) notes.push(`The byte budget (${Math.round(limits.byteBudget / 1024)} KB) was reached, so ${skippedByBudget} selected files were not read.`);
  if (skippedByTime > 0) notes.push(`The time limit (${Math.round(limits.timeMs / 1000)} seconds) was reached, so ${skippedByTime} selected files were not read. Ask again to read them.`);
  if (symbols.length > 0) notes.push("Key symbols come from line patterns, not a parser, so they are approximate.");
  if (plan.layers.length > 0) notes.push("The architecture overview is read from folder names, so it is a hint and not proof.");
  if (unanswered > 0) notes.push("GitHub did not answer for some files, so this study is incomplete.");
  notes.push("Nothing in the repository was run or installed. File text is shown as plain text only.");

  return {
    schemaVersion: 1,
    owner: target.owner,
    repo: target.repo,
    branch: target.branch,
    fullName: `${target.owner}/${target.repo}`,
    generatedAt: input.generatedAt,
    status: plan.status,
    complete: plan.status === "ok" && unanswered === 0 && skippedByTime === 0 && !plan.treeTruncated,
    mode: plan.mode,
    coverage: {
      discovered: plan.files.length,
      excluded,
      inspectable,
      selected: plan.choices.length,
      read,
      partial,
      notSelected: inspectable - plan.choices.length,
      treeTruncated: plan.treeTruncated,
      invalidPaths: plan.invalidPaths,
      bytesRead,
      maxFiles: limits.maxFiles,
      byteBudget: limits.byteBudget,
      skippedByBudget,
      skippedByTime,
    },
    folders: plan.folders,
    layers: plan.layers,
    packages: plan.packages,
    packagesTotal: plan.packagesTotal,
    stack: stackOf(plan, plan.folders),
    license,
    entryPoints,
    files,
    notRead: notReadAll.slice(0, MAX_LISTED_NOT_READ),
    symbols,
    dependencies: {
      count: plan.manifest?.dependencyCount ?? 0,
      items: plan.manifest?.dependencies ?? [],
    },
    excluded: [...excludedCounts.entries()]
      .map(([reason, n]) => ({ reason: EXCLUSION_TEXT[reason], count: n }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    notes: notes.slice(0, 16),
  };
}
