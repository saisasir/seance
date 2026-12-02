import type { RecommendationKind } from "./communityFixes";
import type { RepoStatus } from "./status";

// Which decision verdicts the AI may give for a plan. The community-fixes rules (recommend() in communityFixes.ts)
// and the status are decided by code. The AI's verdict must not contradict them. See .kiro/specs/recovery-plan-sections.

/** go: revive the original. fork: fork it or adopt a community fork. replace: move to an alternative. */
export const VERDICTS = ["go", "fork", "replace", "do-not-revive"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** Plain labels, shared by the page and the exports. */
export const VERDICT_LABEL: Record<Verdict, string> = {
  go: "Go: revive the original project",
  fork: "Fork: fork it, or adopt a community fork",
  replace: "Replace: move to an alternative",
  "do-not-revive": "Do not revive",
};

const BY_STATUS: Record<RepoStatus, readonly Verdict[]> = {
  alive: ["go"],
  complete: ["go", "fork", "replace"],
  dead: VERDICTS,
};

const BY_RECOMMENDATION: Record<RecommendationKind, readonly Verdict[]> = {
  continue: ["go"],
  "adopt-fork": ["fork"],
  "review-pulls": ["go", "fork"],
  "reuse-contribution": ["fork", "replace"],
  none: VERDICTS,
  unknown: VERDICTS,
};

/**
 * The verdicts that do not contradict the status or the code's recommendation. `kind` is null when the community
 * section failed. If the two sets share nothing (a pair recommend() never produces), the recommendation's set wins.
 */
export function allowedVerdicts(status: RepoStatus, kind: RecommendationKind | null): Verdict[] {
  const byRecommendation = kind === null ? VERDICTS : BY_RECOMMENDATION[kind];
  const both = VERDICTS.filter((v) => BY_STATUS[status].includes(v) && byRecommendation.includes(v));
  return both.length > 0 ? both : VERDICTS.filter((v) => byRecommendation.includes(v));
}
