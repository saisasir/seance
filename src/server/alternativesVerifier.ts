import "server-only";
import {
  finalizeAlternatives,
  MAX_ALTERNATIVE_SEARCHES,
  pickMatch,
  proposedSlug,
  searchQueryFor,
  type CheckedAlternative,
  type SearchOutcome,
} from "@/lib/alternatives";
import type { Autopsy } from "@/lib/autopsy";
import { GitHubError, type GitHubClient } from "./github";

export type AlternativesVerifier = {
  verify(alternatives: Autopsy["modernAlternatives"]): Promise<CheckedAlternative[]>;
};

/**
 * Checks each suggested alternative with one GitHub repository search, at most 3 per report, in parallel.
 * A failed search marks that alternative unverified. It never fails the report.
 */
export function createAlternativesVerifier(deps: {
  github: Pick<GitHubClient, "searchRepositories">;
  log?: (message: string) => void;
}): AlternativesVerifier {
  const { github, log = console.error } = deps;

  async function check(alt: Autopsy["modernAlternatives"][number]): Promise<SearchOutcome> {
    const query = searchQueryFor(alt);
    if (query === null) return { kind: "not_found" };
    try {
      const items = await github.searchRepositories(query, { sortByStars: proposedSlug(alt) === null });
      const item = pickMatch(alt, items);
      return item ? { kind: "found", item } : { kind: "not_found" };
    } catch (e) {
      if (!(e instanceof GitHubError)) throw e;
      log(`alternatives: search ${e.code} status=${e.status ?? "none"}`);
      return { kind: "error" };
    }
  }

  return {
    async verify(alternatives) {
      const budget = alternatives.slice(0, MAX_ALTERNATIVE_SEARCHES);
      const outcomes = await Promise.all(budget.map(check));
      return finalizeAlternatives(budget, outcomes);
    },
  };
}
