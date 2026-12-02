import { z } from "zod";
import type { GitHubReleaseListItem } from "./schemas";
// Release history for the project timeline. Pure: it reads only what the GitHub client fetched.
// See .kiro/specs/timeline-history. A date is never guessed: a release with no valid date is left out and counted.
export const RELEASE_LIMIT = 100;
export const MAX_NAME = 80;
/** A longer tag is shown cut short and gets no link, because a link built from a cut tag would be a guess. */
export const MAX_TAG_FOR_LINK = 100;
const DAY_MS = 86_400_000;
const isoDate = z.iso.datetime({ offset: true });
export const releaseReportSchema = z.object({
  owner: z.string(),
  repo: z.string(),
  checkedAt: isoDate,
  /** False when GitHub did not answer. Then `releases` is empty and means "unknown", not "none". */
  available: z.boolean(),
  /** True when GitHub returned 100 items, so older releases may exist. */
  capped: z.boolean(),
  /** Published releases left out for having no valid date, a date in the future, or a tag with whitespace. */
  undated: z.number().int().nonnegative(),
  releases: z
    .array(
      z.object({
        tag: z.string().min(1).max(MAX_TAG_FOR_LINK + 1),
        name: z.string().max(MAX_NAME).nullable(),
        publishedAt: isoDate,
        prerelease: z.boolean(),
        url: z
          .string()
          .regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/[\w%.~!*'()-]+$/)
          .nullable(),
      }),
    )
    .max(RELEASE_LIMIT),
});
export type ReleaseReport = z.infer<typeof releaseReportSchema>;
export type ReleaseItem = ReleaseReport["releases"][number];
/** The release page, built from a fixed base and encoded parts. Null when the tag is too long to link honestly. */
export function releaseUrl(owner: string, repo: string, tag: string): string | null {
  if (tag.length > MAX_TAG_FOR_LINK) return null;
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tag/${encodeURIComponent(tag)}`;
}
const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/**
 * `raw` is the validated list from GitHub, or null when GitHub did not answer. Newest release first.
 * Drafts are dropped. A release counts only with a real date that is not more than a day after `now`.
 */
export function buildReleaseReport(ref: { owner: string; repo: string }, raw: readonly GitHubReleaseListItem[] | null, now: Date): ReleaseReport {
  const base = { owner: ref.owner, repo: ref.repo, checkedAt: now.toISOString() };
  if (raw === null) return { ...base, available: false, capped: false, undated: 0, releases: [] };
  const limit = now.getTime() + DAY_MS;
  let undated = 0;
  const releases: ReleaseItem[] = [];
  for (const r of raw) {
    if (r.draft === true) continue;
    const t = r.published_at ? Date.parse(r.published_at) : Number.NaN;
    // A git tag never holds whitespace, so a tag that does is not a real tag and no link is built for it.
    if (!r.published_at || Number.isNaN(t) || t > limit || /\s/.test(r.tag_name)) {
      undated += 1;
      continue;
    }
    const name = r.name ? cap(oneLine(r.name), MAX_NAME) : "";
    releases.push({
      tag: cap(r.tag_name, MAX_TAG_FOR_LINK + 1),
      name: name === "" ? null : name,
      publishedAt: new Date(t).toISOString(),
      prerelease: r.prerelease === true,
      url: releaseUrl(ref.owner, ref.repo, r.tag_name),
    });
  }
  releases.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { ...base, available: true, capped: raw.length >= RELEASE_LIMIT, undated, releases };
}
/** Releases per UTC calendar year, from the first year to the last, with zero for the years in between. Oldest first. */
export function releasesPerYear(releases: readonly { publishedAt: string }[]): { year: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const r of releases) {
    const y = new Date(r.publishedAt).getUTCFullYear();
    counts.set(y, (counts.get(y) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const years = [...counts.keys()];
  const first = Math.min(...years);
  const last = Math.max(...years);
  return Array.from({ length: last - first + 1 }, (_, i) => ({ year: first + i, count: counts.get(first + i) ?? 0 }));
}
