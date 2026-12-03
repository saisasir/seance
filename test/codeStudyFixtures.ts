import { finishStudy, planStudy, type CodeStudyReport, type MemberManifest, type ReadOutcome, type StudyPlan } from "../src/lib/codeStudy";
import { MODE_LIMITS, discoverWorkspaces, treeFiles, type RawTreeEntry, type StudyMode } from "../src/lib/codeStudyPaths";

/** A small repository for the code study. Every file it names is listed here, so a test knows what the study can read. */
export const TREE: RawTreeEntry[] = [
  { path: "README.md", type: "blob", size: 120 },
  { path: "LICENSE", type: "blob", size: 1100 },
  { path: "package.json", type: "blob", size: 300 },
  { path: "src", type: "tree" },
  { path: "src/index.ts", type: "blob", size: 2000 },
  { path: "src/lib/util.ts", type: "blob", size: 500 },
  { path: "tests/index.test.ts", type: "blob", size: 300 },
  { path: ".env.local", type: "blob", size: 40 },
  { path: "dist/cli.js", type: "blob", size: 800 },
  { path: "dist/index.js", type: "blob", size: 900 },
  { path: "package-lock.json", type: "blob", size: 9000 },
  { path: "public/logo.png", type: "blob", size: 4000 },
];

export const FILES: Record<string, string> = {
  "README.md": "# Acme Widget\n\nA small widget.\n",
  LICENSE: "MIT License\n\nCopyright (c) 2026 acme\n\nPermission is hereby granted, free of charge, to any person obtaining a copy.\n",
  "package.json": JSON.stringify({
    name: "acme-widget",
    main: "src/index.ts",
    bin: { widget: "./dist/cli.js" },
    dependencies: { "left-pad": "^1.3.0", next: "^15.0.0" },
    devDependencies: { vitest: "^2.0.0" },
  }),
  "src/index.ts": [
    'import { add } from "./lib/util";',
    'export const apiKey = "sk-abcdefghijklmnop1234";',
    "export function greet(name: string): string {",
    "  return `hello ${name} ${add(1, 2)}`;",
    "}",
  ].join("\n"),
  "src/lib/util.ts": "export const add = (a: number, b: number) => a + b;\n",
  "tests/index.test.ts": 'import { add } from "../src/lib/util";\n',
};

/** A workspace repository: three packages in two folders, one package the globs exclude, and a Next.js route in an app. */
export const MONOREPO_TREE: RawTreeEntry[] = [
  { path: "README.md", type: "blob", size: 100 },
  { path: "LICENSE", type: "blob", size: 1100 },
  { path: "package.json", type: "blob", size: 200 },
  { path: "tsconfig.json", type: "blob", size: 100 },
  { path: "packages/core/package.json", type: "blob", size: 200 },
  { path: "packages/core/src/index.ts", type: "blob", size: 900 },
  { path: "packages/core/src/cli.ts", type: "blob", size: 700 },
  { path: "packages/core/src/db/schema.ts", type: "blob", size: 600 },
  { path: "packages/ui/package.json", type: "blob", size: 150 },
  { path: "packages/ui/src/index.tsx", type: "blob", size: 800 },
  { path: "packages/legacy/package.json", type: "blob", size: 150 },
  { path: "packages/legacy/index.js", type: "blob", size: 400 },
  { path: "apps/web/package.json", type: "blob", size: 180 },
  { path: "apps/web/server.ts", type: "blob", size: 500 },
  { path: "apps/web/src/app/api/x/route.ts", type: "blob", size: 300 },
  { path: "apps/web/tests/web.test.ts", type: "blob", size: 200 },
];

export const MONOREPO_FILES: Record<string, string> = {
  "README.md": "# Mono\n",
  LICENSE: "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy.\n",
  "package.json": JSON.stringify({ name: "mono", private: true, workspaces: ["packages/*", "apps/*", "!packages/legacy"] }),
  "tsconfig.json": "{}",
  "packages/core/package.json": JSON.stringify({ name: "@mono/core", main: "src/index.ts", bin: { core: "src/cli.ts" }, dependencies: { zod: "^4.0.0" } }),
  "packages/core/src/index.ts": "export const core = 1;\n",
  "packages/core/src/cli.ts": "export function run() {}\n",
  "packages/core/src/db/schema.ts": "export const users = {};\n",
  "packages/ui/package.json": JSON.stringify({ name: "@mono/ui", main: "src/index.tsx" }),
  "packages/ui/src/index.tsx": "export const Button = () => null;\n",
  "packages/legacy/package.json": JSON.stringify({ name: "legacy", main: "index.js" }),
  "packages/legacy/index.js": "module.exports = {};\n",
  "apps/web/package.json": JSON.stringify({ name: "web", main: "server.ts", dependencies: { next: "^15.0.0" } }),
  "apps/web/server.ts": "export const server = true;\n",
  "apps/web/src/app/api/x/route.ts": "export function GET() {}\n",
  "apps/web/tests/web.test.ts": "export {};\n",
};

/**
 * Plans and finishes a study the way the service does, with every chosen file read from `files` (an empty text when the
 * file is not listed there). `overrides` replaces the read of a path. Pure, so a test needs no fake GitHub.
 */
export function runStudy(options: {
  tree: readonly RawTreeEntry[];
  files: Record<string, string>;
  mode?: StudyMode;
  overrides?: Record<string, ReadOutcome>;
}): { plan: StudyPlan; outcomes: Map<string, ReadOutcome>; report: CodeStudyReport } {
  const mode = options.mode ?? "standard";
  const rootText = options.files["package.json"] ?? null;
  const workspaces = discoverWorkspaces({
    files: treeFiles(options.tree).files,
    rootText,
    pnpmText: options.files["pnpm-workspace.yaml"] ?? null,
    limit: MODE_LIMITS[mode].memberManifests,
  });
  const members: MemberManifest[] = workspaces.dirs.map((dir) => ({ dir, text: options.files[`${dir}/package.json`] ?? null }));
  const plan = planStudy({
    tree: { status: "ok", entries: options.tree, truncated: false },
    rootManifest: rootText === null ? { status: "absent" } : { status: "ok", text: rootText },
    mode,
    members,
    workspaceTotal: workspaces.total,
  });
  const outcomes = new Map<string, ReadOutcome>();
  for (const choice of plan.choices) {
    const text = options.files[choice.path] ?? "";
    outcomes.set(choice.path, { status: "ok", text, truncated: false, bytes: text.length });
  }
  for (const [path, outcome] of Object.entries(options.overrides ?? {})) outcomes.set(path, outcome);
  const report = finishStudy({
    plan,
    outcomes,
    target: { owner: "acme", repo: "widget", branch: "main" },
    generatedAt: "2026-06-15T12:00:00.000Z",
    rootManifestUnavailable: false,
  });
  return { plan, outcomes, report };
}

/** The study of the small fixture repository. */
export function studyFixture(options: { overrides?: Record<string, ReadOutcome>; mode?: StudyMode } = {}) {
  return runStudy({ tree: TREE, files: FILES, ...options });
}
