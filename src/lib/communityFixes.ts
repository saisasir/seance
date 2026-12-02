import { z } from "zod";
import {
  repoFullName,
  type GitHubChangedFile,
  type GitHubCompare,
  type GitHubOpenPull,
  type VitalSigns,
} from "./schemas";
import { STATUSES } from "./status";
import { isBotUser } from "./vitals";

// Community fixes waiting: which open pull requests and forks carry real code changes. Pure, no AI.
// See .kiro/specs/community-fixes.

export const OPEN_PULL_SAMPLE = 30;
export const PULL_CANDIDATE_LIMIT = 5;
export const PULL_FILES_LIMIT = 100;
export const COMPARE_FILES_LIMIT = 300;
export const COMPARE_COMMITS_PER_PAGE = 20;
export const FINDINGS_PER_KIND = 5;
export const ADOPT_MIN_COMMITS = 3;
const ADOPT_RECENT_DAYS = 365;
const DAY_MS = 86_400_000;
const MESSAGE_LIMIT = 120;
const KEYWORD_TEXT_LIMIT = 300;

export const FILE_CATEGORIES = ["source", "tests", "dependencies", "docs", "ci", "other"] as const;
export type FileCategory = (typeof FILE_CATEGORIES)[number];

const MEANINGFUL: ReadonlySet<FileCategory> = new Set(["source", "tests", "dependencies"]);

const DEPENDENCY_FILES = new Set([
  "package.json", "package-lock.json", "npm-shrinkwrap.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb",
  "requirements.txt", "pyproject.toml", "poetry.lock", "setup.py", "setup.cfg", "pipfile", "pipfile.lock",
  "go.mod", "go.sum", "cargo.toml", "cargo.lock", "gemfile", "gemfile.lock", "pom.xml", "build.gradle",
  "build.gradle.kts", "composer.json", "composer.lock",
]);
const CI_PREFIXES = [".github/", ".circleci/"];
const CI_FILES = new Set([".travis.yml", "appveyor.yml", ".appveyor.yml", "azure-pipelines.yml", ".gitlab-ci.yml", "jenkinsfile"]);
const TEST_FOLDERS = new Set(["test", "tests", "__tests__", "spec", "specs"]);
const DOC_EXTENSIONS = new Set(["md", "markdown", "rst", "txt", "adoc", "png", "jpg", "jpeg", "gif", "svg", "webp", "ico"]);
const DOC_FOLDERS = new Set(["docs", "doc"]);
/** Base names (before the first dot) that are docs only with no extension or a docs extension: LICENSE, CHANGELOG.md. */
const DOC_STEMS = new Set(["license", "licence", "changelog", "changes", "authors", "contributors", "contributing", "history", "readme", "notice", "copying", "code_of_conduct", "security"]);
const isDocStem = (stem: string) => DOC_STEMS.has(stem) || stem.startsWith("license-") || stem.startsWith("licence-");
const SOURCE_EXTENSIONS = new Set([
  "js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts", "py", "rb", "go", "rs", "java", "kt", "kts", "scala",
  "c", "h", "cc", "cpp", "cxx", "hpp", "cs", "swift", "m", "mm", "php", "lua", "pl", "sh", "bash", "ex", "exs",
  "erl", "hs", "clj", "dart", "vue", "svelte", "css", "scss", "sass", "less", "html", "sql", "r", "jl", "zig",
  "nim", "coffee", "elm", "ml",
]);

/**
 * Exactly one category per path. Checked in a fixed order: dependencies, CI, tests, docs, source, other.
 * Plain string operations only, so a hostile file name cannot slow it down.
 */
export function fileCategory(path: string): FileCategory {
  const lower = path.toLowerCase();
  const segments = lower.split("/");
  const base = segments[segments.length - 1] ?? "";
  const folders = segments.slice(0, -1);
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1) : "";

  if (DEPENDENCY_FILES.has(base) || (base.startsWith("requirements") && base.endsWith(".txt"))) return "dependencies";
  if (CI_PREFIXES.some((p) => lower.startsWith(p)) || CI_FILES.has(base)) return "ci";
  if (
    folders.some((f) => TEST_FOLDERS.has(f)) ||
    base.includes(".test.") ||
    base.includes(".spec.") ||
    base.startsWith("test_") ||
    base.endsWith("_test.go") ||
    base.endsWith("_test.py")
  ) {
    return "tests";
  }
  const stem = dot > 0 ? base.slice(0, base.indexOf(".")) : base;
  if (DOC_EXTENSIONS.has(ext) || folders.some((f) => DOC_FOLDERS.has(f)) || (isDocStem(stem) && ext === "")) {
    return "docs";
  }
  if (SOURCE_EXTENSIONS.has(ext)) return "source";
  return "other";
}

/** Categories touched, in the fixed FILE_CATEGORIES order. */
export function categoriesOf(files: readonly GitHubChangedFile[]): FileCategory[] {
  const seen = new Set(files.map((f) => fileCategory(f.filename)));
  return FILE_CATEGORIES.filter((c) => seen.has(c));
}

/** Meaningful when at least one file is source, tests or dependencies. Docs, CI and other files never count. */
export function isMeaningful(files: readonly GitHubChangedFile[]): boolean {
  return files.some((f) => MEANINGFUL.has(fileCategory(f.filename)));
}

const LABELS: Record<FileCategory, string> = {
  source: "source file",
  tests: "test file",
  dependencies: "dependency file",
  docs: "docs file",
  ci: "CI file",
  other: "other file",
};

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Top-level folders touched by source files, at most 3. Files at the root give "the root". */
function sourceFolders(files: readonly GitHubChangedFile[]): string[] {
  const folders = new Set<string>();
  for (const f of files) {
    if (fileCategory(f.filename) !== "source") continue;
    const parts = f.filename.split("/");
    folders.add(parts.length > 1 ? `${parts[0]}/` : "the root");
  }
  return [...folders].sort().slice(0, 3);
}

/** "Changes 4 source files in lib/ and 1 dependency file (+120, -30 lines)." Built from the file list only. */
export function describeChange(files: readonly GitHubChangedFile[], truncated: boolean): string {
  const counts = new Map<FileCategory, number>();
  for (const f of files) {
    const c = fileCategory(f.filename);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const parts = FILE_CATEGORIES.flatMap((c) => {
    const n = counts.get(c);
    if (!n) return [];
    const phrase = `${n} ${LABELS[c]}${n === 1 ? "" : "s"}`;
    if (c !== "source") return [phrase];
    const folders = sourceFolders(files);
    return [folders.length > 0 ? `${phrase} in ${joinList(folders)}` : phrase];
  });
  const additions = files.reduce((sum, f) => sum + f.additions, 0);
  const deletions = files.reduce((sum, f) => sum + f.deletions, 0);
  const sentence = `Changes ${joinList(parts)} (+${additions}, -${deletions} lines).`;
  return truncated ? `${sentence} GitHub listed only the first ${files.length} files.` : sentence;
}

const SECURITY_WORDS = new Set(["security", "cve", "vulnerability", "vulnerabilities", "xss", "injection"]);
const FIX_WORDS = new Set(["fix", "fixes", "fixed", "bug", "bugs", "crash", "leak", "memory"]);
const COMPAT_WORDS = new Set(["node", "python", "typescript", "types", "esm", "compat", "compatibility", "upgrade", "migrate"]);

/** Lowercase whole words, from text capped at 300 characters. Splitting on non-alphanumerics never backtracks. */
function words(texts: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) {
    for (const w of t.slice(0, KEYWORD_TEXT_LIMIT).toLowerCase().split(/[^a-z0-9]+/)) if (w) out.add(w);
  }
  return out;
}

const hasAny = (found: Set<string>, wanted: Set<string>) => [...wanted].some((w) => found.has(w));

/** Fixed rules on the categories and on whole words in the title or commit messages. At most 3 reasons. */
export function whyItMatters(categories: readonly FileCategory[], texts: readonly string[]): string[] {
  const found = words(texts);
  const reasons: string[] = [];
  if (hasAny(found, SECURITY_WORDS)) reasons.push("Mentions a security fix in its title or commits.");
  if (hasAny(found, FIX_WORDS)) reasons.push("Mentions a bug fix in its title or commits.");
  if (hasAny(found, COMPAT_WORDS)) reasons.push("Mentions compatibility or upgrade work in its title or commits.");
  if (categories.includes("dependencies")) reasons.push("Updates dependencies, which often fixes install or security problems.");
  if (categories.includes("tests")) reasons.push("Adds or changes tests.");
  if (categories.includes("source") && reasons.length === 0) reasons.push("Changes the code itself.");
  if (reasons.length === 0) reasons.push("Changes files outside the docs and CI.");
  return reasons.slice(0, 3);
}

/** Open pull requests worth reading: not drafts, not opened by a bot. The 5 most recently updated. */
export function pickCandidatePulls(pulls: readonly GitHubOpenPull[]): GitHubOpenPull[] {
  return pulls
    .filter((p) => p.draft !== true && !isBotUser(p.user))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .slice(0, PULL_CANDIDATE_LIMIT);
}

type CompareCommit = GitHubCompare["commits"][number];

/** A bot commit: a linked bot account, or a git author name ending in "[bot]". */
export function isBotCompareCommit(c: CompareCommit): boolean {
  if (isBotUser(c.author)) return true;
  return /\[bot\]$/i.test((c.author?.login ?? c.commit.author?.name ?? "").trim());
}

const firstLine = (message: string) => {
  const line = (message.split("\n")[0] ?? "").trim();
  return line.length > MESSAGE_LIMIT ? `${line.slice(0, MESSAGE_LIMIT - 1)}…` : line;
};

// ---- Report shape ----

const findingUrl = z.string().regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\/pull\/\d+)?$/);
const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

export const findingSchema = z.object({
  id: z.string().min(1).max(220),
  kind: z.enum(["pull", "fork"]),
  /** Pull request title, or the fork's full name. Untrusted text: always shown as plain text. */
  title: z.string().max(300),
  number: z.number().int().positive().nullable(),
  repoFullName,
  author: z.string().max(100).nullable(),
  /** Pull requests: last updated. Forks: last human commit, or last push when not every commit was read. */
  date: isoDate.nullable(),
  dateKind: z.enum(["updated", "last-commit", "last-push"]),
  url: findingUrl,
  files: z.object({ count, additions: count, deletions: count, truncated: z.boolean() }),
  categories: z.array(z.enum(FILE_CATEGORIES)).max(FILE_CATEGORIES.length),
  whatChanged: z.string().min(1).max(400),
  whyItMatters: z.array(z.string().min(1)).min(1).max(3),
  /** Forks only. GitHub's count of commits ahead. */
  commitsAhead: count.nullable(),
  /** Forks only. Human commits among those read. */
  humanCommitsAhead: count.nullable(),
  commitsRead: count.nullable(),
  commitMessages: z.array(z.string().max(MESSAGE_LIMIT)).max(3),
});
export type CommunityFinding = z.infer<typeof findingSchema>;

// ---- Community-maintained fork (.kiro/specs/community-maintained) ----

export const MAINTAINED_RECENT_DAYS = 180;
export const MAINTAINED_MIN_COMMITS = ADOPT_MIN_COMMITS;
export const MAINTAINED_MAX = 3;

const forkUrl = z.string().regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/);

/** A fork that is ahead with real source changes and was pushed recently. A fact about activity, not a successor claim. */
export const maintainedForkSchema = z.object({
  /** The ID of the matching fork finding, so the recovery plan already has it as evidence. */
  id: z.string().min(1).max(220).startsWith("FORK-"),
  fullName: repoFullName,
  url: forkUrl,
  commitsAhead: count,
  humanCommitsAhead: count,
  /** GitHub's count of commits the fork lacks from upstream. Null when GitHub left it out: unknown, not 0. */
  behindBy: count.nullable(),
  pushedAt: isoDate,
  /** The latest human commit ahead, only when every commit ahead was read. */
  lastCommitAhead: isoDate.nullable(),
  categories: z.array(z.enum(FILE_CATEGORIES)).max(FILE_CATEGORIES.length),
  summary: z.string().min(1).max(500),
});
export type MaintainedFork = z.infer<typeof maintainedForkSchema>;

const plainDay = (iso: string) => iso.slice(0, 10);

/**
 * Forks worth calling community-maintained, from fork findings that already passed the compare checks.
 * Each needs a source file, at least MAINTAINED_MIN_COMMITS human commits ahead, and a known push date within
 * MAINTAINED_RECENT_DAYS. Unknown is never enough. At most MAINTAINED_MAX, most recent push first.
 */
export function pickMaintainedForks(
  forks: readonly CommunityFinding[],
  extra: ReadonlyMap<string, { pushedAt: string | null; behindBy: number | null }>,
  upstream: string,
  now: Date,
): MaintainedFork[] {
  const earliest = now.getTime() - MAINTAINED_RECENT_DAYS * DAY_MS;
  const picked: MaintainedFork[] = [];
  for (const f of forks) {
    const info = extra.get(f.repoFullName);
    const pushedAt = info?.pushedAt ?? null;
    if (f.kind !== "fork" || pushedAt === null || Date.parse(pushedAt) < earliest) continue;
    if (!f.categories.includes("source") || (f.humanCommitsAhead ?? 0) < MAINTAINED_MIN_COMMITS) continue;
    const behindBy = info?.behindBy ?? null;
    const ahead = f.commitsAhead ?? 0;
    picked.push({
      id: f.id,
      fullName: f.repoFullName,
      url: `https://github.com/${f.repoFullName}`,
      commitsAhead: ahead,
      humanCommitsAhead: f.humanCommitsAhead ?? 0,
      behindBy,
      pushedAt,
      lastCommitAhead: f.dateKind === "last-commit" ? f.date : null,
      categories: f.categories,
      summary:
        `GitHub shows this fork ${ahead} commits ahead of ${upstream} (${f.humanCommitsAhead ?? 0} by people), ` +
        `behind: ${behindBy === null ? "unknown" : `${behindBy} commits`}. Last push on ${plainDay(pushedAt)}. ` +
        `It changes ${f.categories.join(", ")} files. The push date is the fork's own activity, not a promise of support.`,
    });
  }
  return picked
    .sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt) || b.humanCommitsAhead - a.humanCommitsAhead)
    .slice(0, MAINTAINED_MAX);
}

/** "unknown": nothing found, but GitHub left part of the sample unanswered, so "none" would be a guess. */
export const RECOMMENDATIONS = ["continue", "adopt-fork", "review-pulls", "reuse-contribution", "none", "unknown"] as const;
export type RecommendationKind = (typeof RECOMMENDATIONS)[number];

export const communityReportSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  status: z.enum(STATUSES),
  defaultBranch: z.string().min(1),
  checkedAt: isoDate,
  pulls: z.object({
    available: z.boolean(),
    sampled: count.max(OPEN_PULL_SAMPLE),
    candidates: count.max(OPEN_PULL_SAMPLE),
    checked: count.max(PULL_CANDIDATE_LIMIT),
  }),
  forks: z.object({ compared: z.array(repoFullName).max(5) }),
  notChecked: z.array(z.object({ id: z.string().min(1), reason: z.enum(["unavailable", "branch-missing"]) })).max(10),
  /** True when every part GitHub was asked for answered. Only complete sections are cached. */
  complete: z.boolean(),
  findings: z.array(findingSchema).max(FINDINGS_PER_KIND * 2),
  /** Forks that look community-maintained. A subset of the fork findings. Empty means none qualified. */
  maintainedForks: z.array(maintainedForkSchema).max(MAINTAINED_MAX),
  recommendation: z.object({
    kind: z.enum(RECOMMENDATIONS),
    title: z.string().min(1),
    detail: z.string().min(1),
    basedOn: z.array(z.string()).max(FINDINGS_PER_KIND * 2),
  }),
});
export type CommunityReport = z.infer<typeof communityReportSchema>;

// ---- Building the report ----

export type ForkCompareResult =
  | { kind: "ok"; compare: GitHubCompare }
  | { kind: "branch-missing" }
  | { kind: "unavailable" };

export type CommunityRaw = {
  /** Null when GitHub did not answer the pull request list. */
  pulls: GitHubOpenPull[] | null;
  /** File lists for the candidates. Null files: GitHub did not answer for that one. */
  pullFiles: { number: number; files: GitHubChangedFile[] | null }[];
  forks: { fullName: string; result: ForkCompareResult }[];
};

export type CommunityVitals = Pick<VitalSigns, "owner" | "repo" | "status" | "activeForks"> & {
  metadata: Pick<VitalSigns["metadata"], "defaultBranch">;
};

export const pullId = (n: number) => `PR-${n}`;
export const forkId = (fullName: string) => `FORK-${fullName}`;

const totals = (files: readonly GitHubChangedFile[], truncated: boolean) => ({
  count: files.length,
  additions: files.reduce((s, f) => s + f.additions, 0),
  deletions: files.reduce((s, f) => s + f.deletions, 0),
  truncated,
});

function pullFinding(v: CommunityVitals, p: GitHubOpenPull, files: GitHubChangedFile[]): CommunityFinding {
  const truncated = files.length >= PULL_FILES_LIMIT;
  const categories = categoriesOf(files);
  return {
    id: pullId(p.number),
    kind: "pull",
    title: p.title.slice(0, 300),
    number: p.number,
    repoFullName: `${v.owner}/${v.repo}`,
    author: p.user?.login.slice(0, 100) ?? null,
    date: p.updated_at,
    dateKind: "updated",
    url: `https://github.com/${v.owner}/${v.repo}/pull/${p.number}`,
    files: totals(files, truncated),
    categories,
    whatChanged: describeChange(files, truncated),
    whyItMatters: whyItMatters(categories, [p.title]),
    commitsAhead: null,
    humanCommitsAhead: null,
    commitsRead: null,
    commitMessages: [],
  };
}

function forkFinding(fullName: string, pushedAt: string | null, compare: GitHubCompare): CommunityFinding | null {
  const human = compare.commits.filter((c) => !isBotCompareCommit(c));
  const files = (compare.files ?? []).slice(0, COMPARE_FILES_LIMIT);
  if (compare.ahead_by === 0 || human.length === 0 || !isMeaningful(files)) return null;

  // Paged compares return the oldest commits first, so the newest commit is only known when all were read.
  const allRead = compare.commits.length >= compare.ahead_by;
  const lastCommit = human.reduce<string | null>((latest, c) => {
    const d = c.commit.author?.date;
    return d && (latest === null || Date.parse(d) > Date.parse(latest)) ? d : latest;
  }, null);
  const useCommit = allRead && lastCommit !== null;
  const messages = human.slice(-3).reverse().map((c) => firstLine(c.commit.message)).filter((m) => m.length > 0);
  const truncated = files.length >= COMPARE_FILES_LIMIT;
  const categories = categoriesOf(files);
  const owner = fullName.split("/")[0] ?? null;

  return {
    id: forkId(fullName),
    kind: "fork",
    title: fullName,
    number: null,
    repoFullName: fullName,
    author: owner,
    date: useCommit ? lastCommit : pushedAt,
    dateKind: useCommit ? "last-commit" : "last-push",
    url: `https://github.com/${fullName}`,
    files: totals(files, truncated),
    categories,
    whatChanged: describeChange(files, truncated),
    whyItMatters: whyItMatters(categories, human.map((c) => c.commit.message)),
    commitsAhead: compare.ahead_by,
    humanCommitsAhead: human.length,
    commitsRead: compare.commits.length,
    commitMessages: messages,
  };
}

const time = (iso: string | null) => (iso === null ? -Infinity : Date.parse(iso));
const day = (iso: string | null) => (iso === null ? "an unknown date" : iso.slice(0, 10));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Fixed rules, first match wins. See Requirement 4.3. `complete` is false when GitHub left part unanswered. */
export function recommend(
  v: CommunityVitals,
  pulls: readonly CommunityFinding[],
  forks: readonly CommunityFinding[],
  now: Date,
  complete = true,
): CommunityReport["recommendation"] {
  const name = `${v.owner}/${v.repo}`;
  if (v.status === "alive") {
    return {
      kind: "continue",
      title: "Continue the original project",
      detail:
        pulls.length > 0
          ? `${name} is alive. Review the open pull requests below with its maintainers before forking.`
          : `${name} is alive. Contribute to it directly instead of forking.`,
      basedOn: pulls.map((f) => f.id),
    };
  }
  const recent = now.getTime() - ADOPT_RECENT_DAYS * DAY_MS;
  const adoptable = forks.find((f) => (f.humanCommitsAhead ?? 0) >= ADOPT_MIN_COMMITS && time(f.date) >= recent);
  if (adoptable) {
    const dateText = adoptable.dateKind === "last-commit" ? `its latest commit on ${day(adoptable.date)}` : `its last push on ${day(adoptable.date)}`;
    return {
      kind: "adopt-fork",
      title: "Adopt a community fork",
      detail: `${adoptable.title} has ${plural(adoptable.humanCommitsAhead ?? 0, "human commit")} ahead of ${name}, with ${dateText}. Review its changes and contact its maintainer before depending on it.`,
      basedOn: [adoptable.id],
    };
  }
  if (pulls.length > 0) {
    return {
      kind: "review-pulls",
      title: "Review the unmerged fixes",
      detail: `${plural(pulls.length, "open pull request")} change real code and were never merged. Review them first, because some fixes may already be written.`,
      basedOn: pulls.map((f) => f.id),
    };
  }
  if (forks.length > 0) {
    return {
      kind: "reuse-contribution",
      title: "Reuse an existing contribution",
      detail: `${plural(forks.length, "fork")} carry code changes that ${name} lacks. Cherry-pick the commits you need.`,
      basedOn: forks.map((f) => f.id),
    };
  }
  if (!complete) {
    return {
      kind: "unknown",
      title: "Community fixes unknown",
      detail: "Nothing turned up in what GitHub answered, but part of the sample went unanswered. Reload in a few minutes to check the rest.",
      basedOn: [],
    };
  }
  return {
    kind: "none",
    title: "No community fixes found",
    detail: "No open pull request or active fork with code changes turned up in the sample. Start from the original, or see the alternatives.",
    basedOn: [],
  };
}

export function buildCommunityFixes(v: CommunityVitals, raw: CommunityRaw, now: Date): CommunityReport {
  const notChecked: CommunityReport["notChecked"] = [];
  const candidates = raw.pulls === null ? [] : pickCandidatePulls(raw.pulls);
  const filesByNumber = new Map(raw.pullFiles.map((p) => [p.number, p.files]));

  const pullFindings: CommunityFinding[] = [];
  let checked = 0;
  for (const p of candidates) {
    const files = filesByNumber.get(p.number);
    if (files === undefined || files === null) {
      notChecked.push({ id: pullId(p.number), reason: "unavailable" });
      continue;
    }
    checked += 1;
    if (isMeaningful(files)) pullFindings.push(pullFinding(v, p, files));
  }

  const pushedAt = new Map(v.activeForks.map((f) => [f.fullName, f.pushedAt]));
  const forkExtra = new Map<string, { pushedAt: string | null; behindBy: number | null }>();
  const forkFindings: CommunityFinding[] = [];
  const compared: string[] = [];
  for (const { fullName, result } of raw.forks) {
    if (result.kind !== "ok") {
      notChecked.push({ id: forkId(fullName), reason: result.kind });
      continue;
    }
    // GitHub can leave out the file list. That is missing data, not proof of no changes.
    if (result.compare.files === undefined && result.compare.ahead_by > 0) {
      notChecked.push({ id: forkId(fullName), reason: "unavailable" });
      continue;
    }
    compared.push(fullName);
    forkExtra.set(fullName, { pushedAt: pushedAt.get(fullName) ?? null, behindBy: result.compare.behind_by ?? null });
    const finding = forkFinding(fullName, pushedAt.get(fullName) ?? null, result.compare);
    if (finding) forkFindings.push(finding);
  }

  pullFindings.sort((a, b) => time(b.date) - time(a.date));
  forkFindings.sort((a, b) => (b.humanCommitsAhead ?? 0) - (a.humanCommitsAhead ?? 0) || time(b.date) - time(a.date));
  const pulls = pullFindings.slice(0, FINDINGS_PER_KIND);
  const forks = forkFindings.slice(0, FINDINGS_PER_KIND);
  const complete = raw.pulls !== null && !notChecked.some((n) => n.reason === "unavailable");

  return {
    owner: v.owner,
    repo: v.repo,
    status: v.status,
    defaultBranch: v.metadata.defaultBranch,
    checkedAt: now.toISOString(),
    pulls: {
      available: raw.pulls !== null,
      sampled: Math.min(raw.pulls?.length ?? 0, OPEN_PULL_SAMPLE),
      candidates: candidates.length,
      checked,
    },
    forks: { compared: compared.slice(0, 5) },
    notChecked: notChecked.slice(0, 10),
    complete,
    findings: [...pulls, ...forks],
    maintainedForks: pickMaintainedForks(forks, forkExtra, `${v.owner}/${v.repo}`, now),
    recommendation: recommend(v, pulls, forks, now, complete),
  };
}
