import type { Autopsy } from "./autopsy";
import type { GitHubSearchItem } from "./schemas";

export const MAX_ALTERNATIVE_SEARCHES = 3;
/** "Well known": a repository named exactly by the model needs this many stars. */
export const MIN_STARS = 1000;
/** A name-only match is weaker evidence, so it needs more stars. */
export const MIN_STARS_BY_NAME = 5000;

type ProposedAlternative = Autopsy["modernAlternatives"][number];

export type CheckedAlternative = {
  name: string;
  oneLiner: string;
  /** True when GitHub search found a matching public repository. False when the search itself failed. */
  verified: boolean;
  /** The matching repository on GitHub. Only set when verified. */
  url: string | null;
};

/** How one search went. "error" means the search failed, not that nothing matched. */
export type SearchOutcome = { kind: "found"; item: GitHubSearchItem } | { kind: "not_found" } | { kind: "error" };

const SLUG = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/;

/** The model's "owner/name", when it is a well-formed repository name. */
export function proposedSlug(alt: ProposedAlternative): string | null {
  const slug = alt.repo?.trim().replace(/^https:\/\/github\.com\//i, "") ?? "";
  const match = SLUG.exec(slug);
  if (!match || /^\.+$/.test(match[2] ?? "")) return null;
  return slug;
}

/** Name reduced to lowercase letters and digits, so "Visual Studio Code" and "visual-studio-code" compare equal. */
export const normalizeName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Search words from the name: letters, digits, spaces, dots, dashes, and underscores only. Null if nothing is left. */
export function searchName(name: string): string | null {
  const cleaned = name.replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return cleaned.length > 0 ? cleaned : null;
}

/** The repository search query for one alternative, or null when there is nothing safe to search for. */
export function searchQueryFor(alt: ProposedAlternative): string | null {
  const slug = proposedSlug(alt);
  if (slug) return `repo:${slug}`;
  const name = searchName(alt.name);
  return name ? `${name} in:name fork:false archived:false` : null;
}

const eligible = (item: GitHubSearchItem, minStars: number) =>
  !item.private && !item.fork && !item.archived && item.stargazers_count >= minStars;

/** The search result that verifies this alternative, or null. */
export function pickMatch(alt: ProposedAlternative, items: readonly GitHubSearchItem[]): GitHubSearchItem | null {
  const slug = proposedSlug(alt);
  if (slug) {
    return items.find((i) => i.full_name.toLowerCase() === slug.toLowerCase() && eligible(i, MIN_STARS)) ?? null;
  }
  const wanted = normalizeName(alt.name);
  if (wanted.length === 0) return null;
  return items.find((i) => normalizeName(i.name) === wanted && eligible(i, MIN_STARS_BY_NAME)) ?? null;
}

/**
 * Final alternatives: verified ones with their GitHub link, unverified ones (search failed) without a link.
 * Alternatives whose search found nothing are dropped. So is any alternative past the search budget.
 */
export function finalizeAlternatives(
  alts: readonly ProposedAlternative[],
  outcomes: readonly SearchOutcome[],
): CheckedAlternative[] {
  return alts.slice(0, MAX_ALTERNATIVE_SEARCHES).flatMap((alt, i): CheckedAlternative[] => {
    const outcome = outcomes[i];
    if (!outcome || outcome.kind === "not_found") return [];
    if (outcome.kind === "error") return [{ name: alt.name, oneLiner: alt.oneLiner, verified: false, url: null }];
    return [{ name: alt.name, oneLiner: alt.oneLiner, verified: true, url: outcome.item.html_url }];
  });
}
