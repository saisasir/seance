import { z } from "zod";
import {
  gitHubRepoUrl,
  repoFullName,
  type GitHubAlternativeRelease,
  type GitHubAlternativeRepo,
  type VitalSigns,
} from "./schemas";

// Living alternatives comparison: facts about each verified alternative, and fixed rules over them. Pure, no AI.
// See .kiro/specs/alternatives-comparison.

export const RECENT_PUSH_DAYS = 180;
export const RELEASE_RECENT_DAYS = 365;
export const STALE_PUSH_DAYS = 365;
export const SIMILAR_ACTIVITY_DAYS = 30;
export const MAX_COMPARED = 3;
/** GitHub requests per alternative: the repository and its latest release. */
export const REQUESTS_PER_ALTERNATIVE = 2;

const DAY_MS = 86_400_000;
const AVERAGE_MONTH_DAYS = 30.4375;

const isoDate = z.iso.datetime({ offset: true });
const count = z.number().int().nonnegative();

// ---- Small helpers ----

const daysBetween = (fromIso: string, now: Date) => Math.max(0, Math.floor((now.getTime() - Date.parse(fromIso)) / DAY_MS));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 months ago". Whole months, "less than a month ago" under one, whole years from 24 months. */
export function agoText(iso: string, now: Date): string {
  const months = Math.floor(daysBetween(iso, now) / AVERAGE_MONTH_DAYS);
  if (months < 1) return "less than a month ago";
  if (months < 24) return `${plural(months, "month")} ago`;
  return `${plural(Math.floor(months / 12), "year")} ago`;
}

const SLUG_FROM_URL = /^https:\/\/github\.com\/([\w.-]{1,100}\/[\w.-]{1,100})$/;

/** "owner/repo" from a verified GitHub repository address, or null. Only this form is ever used to build a request or a link. */
export function slugFromUrl(url: string | null): string | null {
  const slug = url === null ? undefined : SLUG_FROM_URL.exec(url)?.[1];
  return slug !== undefined && repoFullName.safeParse(slug).success ? slug : null;
}

// ---- Input ----

export type AltRaw = {
  /** "owner/repo" from the verified address. */
  slug: string;
  /** The name shown in the report. Plain text. */
  name: string;
  /** Null when GitHub did not answer for the repository. */
  repo: GitHubAlternativeRepo | null;
  /** "none" is a 404: GitHub says there is no release. "unavailable" is a failed request. */
  release: { kind: "ok"; value: GitHubAlternativeRelease } | { kind: "none" } | { kind: "unavailable" };
};

export type OriginalFacts = {
  pushedAt: string | null;
  stars: number;
  archived: boolean;
  /** Null: GitHub detected no licence. */
  license: { spdxId: string | null; name: string } | null;
  lastReleaseDate: string | null;
};

export type OriginalSource = {
  archived: VitalSigns["archived"];
  lastReleaseDate: VitalSigns["lastReleaseDate"];
  metadata: Pick<VitalSigns["metadata"], "stars" | "pushedAt" | "license">;
};

export function originalFactsOf(v: OriginalSource): OriginalFacts {
  return {
    pushedAt: v.metadata.pushedAt,
    stars: v.metadata.stars,
    archived: v.archived,
    license: v.metadata.license,
    lastReleaseDate: v.lastReleaseDate,
  };
}

// ---- Output ----

const reasonSchema = z.object({ id: z.string().min(1).max(40), text: z.string().min(1).max(300) });
export type Reason = z.infer<typeof reasonSchema>;

export const ACTIVITY_COMPARISONS = ["more-active", "less-active", "similar", "unknown"] as const;
export const LICENSE_COMPARISONS = ["same", "different", "unknown"] as const;

const okRowSchema = z.object({
  status: z.literal("ok"),
  name: z.string().min(1).max(80),
  slug: repoFullName,
  url: gitHubRepoUrl,
  lastPush: z.object({ date: isoDate.nullable(), ago: z.string().nullable() }),
  release: z.object({
    state: z.enum(["found", "none", "unknown"]),
    date: isoDate.nullable(),
    tag: z.string().max(200).nullable(),
    ago: z.string().nullable(),
  }),
  license: z.object({ state: z.enum(["found", "none"]), name: z.string().nullable(), spdxId: z.string().nullable() }),
  archived: z.boolean(),
  stars: count,
  forks: count,
  openIssues: count,
  language: z.string().max(100).nullable(),
  vsOriginal: z.object({ activity: z.enum(ACTIVITY_COMPARISONS), license: z.enum(LICENSE_COMPARISONS) }),
  suits: z.array(reasonSchema).max(8),
  notSuit: z.array(reasonSchema).max(8),
});

const unavailableRowSchema = z.object({
  status: z.literal("unavailable"),
  name: z.string().min(1).max(80),
  slug: repoFullName,
  url: gitHubRepoUrl,
  nextStep: z.string().min(1).max(300),
});

export const alternativeRowSchema = z.discriminatedUnion("status", [okRowSchema, unavailableRowSchema]);
export type AlternativeRow = z.infer<typeof alternativeRowSchema>;

export const readyReportSchema = z.object({
  state: z.literal("ready"),
  checkedAt: isoDate,
  original: z.object({
    pushedAt: isoDate.nullable(),
    pushedAgo: z.string().nullable(),
    stars: count,
    archived: z.boolean(),
    licenseName: z.string().nullable(),
    lastReleaseDate: isoDate.nullable(),
  }),
  rows: z.array(alternativeRowSchema).max(MAX_COMPARED),
  /** Verified alternatives past the limit, not compared. */
  omitted: count,
  /** True when every request answered. Only complete answers are cached. */
  complete: z.boolean(),
});
export type AlternativesReady = z.infer<typeof readyReportSchema>;

/** The report is not in the server's memory, so the alternatives are not known to this request. */
export const notReadyReportSchema = z.object({ state: z.literal("not-ready") });

export const alternativesReportSchema = z.discriminatedUnion("state", [readyReportSchema, notReadyReportSchema]);
export type AlternativesReport = z.infer<typeof alternativesReportSchema>;

// ---- Comparison ----

type License = { spdxId: string | null; name: string } | null;

/** "same" only when both have a licence and it matches. Both without one is "unknown": nothing is shared. */
function compareLicense(alt: License, orig: License): (typeof LICENSE_COMPARISONS)[number] {
  if (alt === null && orig === null) return "unknown";
  if (alt === null || orig === null) return "different";
  const usable = (id: string | null) => id !== null && id !== "" && id !== "NOASSERTION";
  if (usable(alt.spdxId) && usable(orig.spdxId)) return alt.spdxId === orig.spdxId ? "same" : "different";
  return alt.name.trim().toLowerCase() === orig.name.trim().toLowerCase() ? "same" : "different";
}

function compareActivity(altPush: string | null, origPush: string | null): (typeof ACTIVITY_COMPARISONS)[number] {
  if (altPush === null || origPush === null) return "unknown";
  const diffDays = (Date.parse(altPush) - Date.parse(origPush)) / DAY_MS;
  if (diffDays > SIMILAR_ACTIVITY_DAYS) return "more-active";
  if (diffDays < -SIMILAR_ACTIVITY_DAYS) return "less-active";
  return "similar";
}

const day = (iso: string) => iso.slice(0, 10);
const licenceName = (l: License) => (l === null ? "no licence" : l.name);

type Release = z.infer<typeof okRowSchema>["release"];

function releaseOf(raw: AltRaw["release"], now: Date): Release {
  if (raw.kind === "none") return { state: "none", date: null, tag: null, ago: null };
  if (raw.kind === "unavailable") return { state: "unknown", date: null, tag: null, ago: null };
  const date = raw.value.published_at ?? null;
  return { state: "found", date, tag: raw.value.tag_name ?? null, ago: date === null ? null : agoText(date, now) };
}

/** Fixed rules. A rule fires only when every value it reads is present. Unknown never fires one. */
function reasons(
  repo: GitHubAlternativeRepo,
  release: Release,
  vs: z.infer<typeof okRowSchema>["vsOriginal"],
  original: OriginalFacts,
  now: Date,
): { suits: Reason[]; notSuit: Reason[] } {
  const suits: Reason[] = [];
  const notSuit: Reason[] = [];
  const license: License = repo.license === null ? null : { spdxId: repo.license.spdx_id, name: repo.license.name };
  const pushDays = repo.pushed_at === null ? null : daysBetween(repo.pushed_at, now);
  const releaseDays = release.date === null ? null : daysBetween(release.date, now);
  const archived = repo.archived;

  // Activity rules never say "may suit you" for an archived repository.
  if (!archived && pushDays !== null && pushDays <= RECENT_PUSH_DAYS) {
    suits.push({ id: "recent-push", text: `GitHub shows its last push ${agoText(repo.pushed_at as string, now)}, within the last 6 months.` });
  }
  if (!archived && vs.activity === "more-active") {
    suits.push({
      id: "more-active",
      text: `GitHub shows a later last push than the original (${day(repo.pushed_at as string)} against ${day(original.pushedAt as string)}).`,
    });
  }
  if (!archived && releaseDays !== null && releaseDays <= RELEASE_RECENT_DAYS) {
    suits.push({ id: "recent-release", text: `GitHub lists a release published ${release.ago ?? agoText(release.date as string, now)}, within the last year.` });
  }
  if (vs.license === "same") {
    suits.push({ id: "same-licence", text: `GitHub lists the same licence as the original (${licenceName(license)}).` });
  }
  if (repo.stargazers_count > original.stars) {
    suits.push({ id: "more-stars", text: `GitHub shows more stars than the original (${repo.stargazers_count} against ${original.stars}).` });
  }

  if (archived) notSuit.push({ id: "archived", text: "GitHub shows the repository is archived, so it is read-only." });
  if (pushDays !== null && pushDays > STALE_PUSH_DAYS) {
    notSuit.push({ id: "stale-push", text: `GitHub shows its last push ${agoText(repo.pushed_at as string, now)}, over a year ago.` });
  }
  if (release.state === "none") notSuit.push({ id: "no-release", text: "GitHub lists no release for it." });
  if (vs.license === "different") {
    notSuit.push({
      id: "licence-differs",
      text: `GitHub lists a different licence from the original (${licenceName(license)} against ${licenceName(original.license)}).`,
    });
  }
  if (license === null) notSuit.push({ id: "no-licence", text: "GitHub detects no licence for it." });
  if (repo.stargazers_count < original.stars) {
    notSuit.push({ id: "fewer-stars", text: `GitHub shows fewer stars than the original (${repo.stargazers_count} against ${original.stars}).` });
  }
  if (vs.activity === "less-active") {
    notSuit.push({
      id: "less-active",
      text: `GitHub shows an earlier last push than the original (${day(repo.pushed_at as string)} against ${day(original.pushedAt as string)}).`,
    });
  }
  return { suits, notSuit };
}

const UNAVAILABLE_NEXT_STEP = "GitHub did not answer for this repository. Open it on GitHub, or reload in a few minutes.";

function rowFor(raw: AltRaw, original: OriginalFacts, now: Date): AlternativeRow {
  const url = `https://github.com/${raw.slug}`;
  const repo = raw.repo;
  if (repo === null) return { status: "unavailable", name: raw.name, slug: raw.slug, url, nextStep: UNAVAILABLE_NEXT_STEP };

  const release = releaseOf(raw.release, now);
  const license: License = repo.license === null ? null : { spdxId: repo.license.spdx_id, name: repo.license.name };
  const vsOriginal = { activity: compareActivity(repo.pushed_at, original.pushedAt), license: compareLicense(license, original.license) };
  const { suits, notSuit } = reasons(repo, release, vsOriginal, original, now);

  return {
    status: "ok",
    name: raw.name,
    slug: raw.slug,
    url,
    lastPush: { date: repo.pushed_at, ago: repo.pushed_at === null ? null : agoText(repo.pushed_at, now) },
    release,
    license: license === null ? { state: "none", name: null, spdxId: null } : { state: "found", name: license.name, spdxId: license.spdxId },
    archived: repo.archived,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    openIssues: repo.open_issues_count,
    language: repo.language ?? null,
    vsOriginal,
    suits,
    notSuit,
  };
}

export function buildAlternativesCompare(
  input: { original: OriginalFacts; alternatives: readonly AltRaw[]; omitted?: number },
  now: Date,
): AlternativesReady {
  const { original } = input;
  const alternatives = input.alternatives.slice(0, MAX_COMPARED);
  const rows = alternatives.map((a) => rowFor(a, original, now));
  const complete = alternatives.every((a) => a.repo !== null && a.release.kind !== "unavailable");
  return {
    state: "ready",
    checkedAt: now.toISOString(),
    original: {
      pushedAt: original.pushedAt,
      pushedAgo: original.pushedAt === null ? null : agoText(original.pushedAt, now),
      stars: original.stars,
      archived: original.archived,
      licenseName: original.license?.name ?? null,
      lastReleaseDate: original.lastReleaseDate,
    },
    rows,
    omitted: (input.omitted ?? 0) + (input.alternatives.length - alternatives.length),
    complete,
  };
}
