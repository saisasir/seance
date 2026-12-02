// Deterministic triage of one package. Pure: it reads only the facts it is given, and never guesses.
// The rules are in .kiro/specs/dependency-checkup/requirements.md, Requirement 2.

export const TRIAGE_CLASSES = ["Healthy", "Finished-Stable", "Watch", "Critical", "Unknown"] as const;
export type TriageClass = (typeof TRIAGE_CLASSES)[number];
export const RECOMMENDATIONS = ["Keep", "Upgrade", "Monitor", "Adopt Fork", "Migrate"] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Release age limits in days. */
export const DECAY_DAYS = 730;
export const AGEING_DAYS = 365;
/** A Scorecard Maintained score below this is decay evidence. */
export const LOW_MAINTAINED = 3;

/** What OSV said about one version. "unknown" means the request failed, which is not the same as "none". */
export type AdvisoryFact = { state: "none" } | { state: "found"; count: number; severity: Severity | null } | { state: "unknown" };

export type DeepFacts =
  | { state: "not-checked" }
  | { state: "failed" }
  | {
      state: "done";
      status: "alive" | "complete" | "dead";
      archived: boolean;
      /** More than one human committer in the last 12 months is false here. Null when unknown. */
      singleContributor: boolean | null;
      /** A community fork with real changes exists. Null when it was not checked or GitHub did not answer. */
      activeFork: boolean | null;
    };

export type PackageFacts = {
  privateOrLocal: boolean;
  registry: "known" | "not-found" | "unavailable";
  /** True when the installed version is exact. When false, every "installed" fact below describes the latest version. */
  installedKnown: boolean;
  deprecatedInstalled: boolean | null;
  deprecatedLatest: boolean | null;
  advisoriesInstalled: AdvisoryFact;
  /** Ignored when `installedKnown` is false. */
  advisoriesLatest: AdvisoryFact;
  daysSinceLatestRelease: number | null;
  /** The Scorecard Maintained check, 0 to 10. Null when unknown. */
  maintainedScore: number | null;
  sourceRepoKnown: boolean;
  /** True when deps.dev verified the link to the source repository. A declared, unverified link can only add bad news. */
  sourceRepoVerified: boolean;
  deep: DeepFacts;
};

export const EVIDENCE_SOURCES = ["manifest", "deps.dev", "osv.dev", "scorecard", "github", "rules"] as const;
export type EvidenceSource = (typeof EVIDENCE_SOURCES)[number];
export type EvidenceItem = { source: EvidenceSource; fact: string };

export type DeepLabel = "deep-checked" | "not deep-checked" | "deep check failed" | "no source repository" | "not looked up";

export type Triage = {
  class: TriageClass;
  recommendation: Recommendation | null;
  /** Plain sentences. Always at least one. */
  reasons: string[];
  /** One item per reason, in the same order: the source of that reason. */
  evidence: EvidenceItem[];
  deepLabel: DeepLabel;
};

/** Worse is higher. Healthy and Finished-Stable are equal. Unknown is between fine and worrying. */
export const CLASS_RANK: Record<TriageClass, number> = { Healthy: 0, "Finished-Stable": 0, Unknown: 1, Watch: 2, Critical: 3 };

const isHigh = (s: Severity | null): boolean => s === "critical" || s === "high";
/** "1 day", "2 days", "2 advisories": a consonant before the final y becomes "ies". */
const plural = (n: number, word: string): string => `${n} ${n === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;

type Outcome = { class: TriageClass; recommendation: Recommendation | null };

function describeAdvisories(a: AdvisoryFact, which: string): string {
  if (a.state === "none") return `No advisories found on ${which} in OSV.`;
  if (a.state === "unknown") return `Advisories on ${which} are unknown: the OSV request failed.`;
  return `${plural(a.count, "advisory")} on ${which} in OSV (highest known severity: ${a.severity ?? "unknown"}).`;
}

function collectReasons(f: PackageFacts): { reasons: string[]; evidence: EvidenceItem[] } {
  const reasons: string[] = [];
  const evidence: EvidenceItem[] = [];
  const add = (source: EvidenceSource, text: string) => {
    reasons.push(text);
    evidence.push({ source, fact: text });
  };
  if (f.privateOrLocal) {
    add("manifest", "This is a private, local or non-registry package. It was not looked up anywhere.");
    return { reasons, evidence };
  }
  const checked = f.installedKnown ? "the installed version" : "the latest version";
  if (!f.installedKnown) add("manifest", "Installed version unknown, checked the latest version.");
  if (f.registry === "not-found") add("deps.dev", "deps.dev does not know this package.");
  if (f.registry === "unavailable") add("deps.dev", "deps.dev did not answer, so registry facts are unknown.");
  if (f.deprecatedInstalled === true) add("deps.dev", `${f.installedKnown ? "The installed version" : "The latest version"} is deprecated.`);
  else if (f.deprecatedInstalled === null && f.registry === "known") add("deps.dev", `Whether ${checked} is deprecated is unknown.`);
  if (f.installedKnown && f.deprecatedLatest === true && f.deprecatedInstalled !== true) add("deps.dev", "The latest version is deprecated.");
  add("osv.dev", describeAdvisories(f.advisoriesInstalled, checked));
  if (f.installedKnown) add("osv.dev", describeAdvisories(f.advisoriesLatest, "the latest version"));
  if (f.daysSinceLatestRelease !== null) add("deps.dev", `The latest release was published ${plural(f.daysSinceLatestRelease, "day")} ago.`);
  else if (f.registry === "known") add("deps.dev", "The date of the latest release is unknown.");
  if (f.maintainedScore !== null) add("scorecard", `OpenSSF Scorecard Maintained check: ${f.maintainedScore} of 10.`);
  if (f.deep.state === "done") {
    const d = f.deep;
    add("github", `Source repository status: ${d.status}.`);
    if (d.archived) add("github", "The source repository is archived.");
    if (d.singleContributor === true) add("github", "One person made every human commit in the last 12 months.");
    if (d.activeFork === true) add("github", "A community fork with real changes exists.");
    if (!f.sourceRepoVerified && (d.status === "alive" || d.status === "complete")) add("rules", "The source repository is declared by the package and deps.dev did not verify it, so its activity does not count as good news.");
  } else if (f.deep.state === "failed") add("rules", "The deep check failed, so repository activity is unknown.");
  else if (f.sourceRepoKnown) add("rules", "Not deep-checked: classified from registry data only.");
  else add("rules", "deps.dev lists no source repository, so repository activity is unknown.");
  return { reasons, evidence };
}

function deepLabelOf(f: PackageFacts): DeepLabel {
  if (f.privateOrLocal) return "not looked up";
  if (f.deep.state === "done") return "deep-checked";
  if (f.deep.state === "failed") return "deep check failed";
  return f.sourceRepoKnown ? "not deep-checked" : "no source repository";
}

function decide(f: PackageFacts): Outcome {
  if (f.privateOrLocal) return { class: "Unknown", recommendation: null };
  const deep = f.deep.state === "done" ? f.deep : null;
  const fork = deep?.activeFork === true;
  // Good news (alive, complete) is used only from a repository that deps.dev verified. Bad news is always used.
  const goodDeep = f.sourceRepoVerified ? deep : null;
  const outcomes: Outcome[] = [];

  // 1. Deprecated, or the source repository is archived.
  const deprecated = f.deprecatedInstalled === true;
  if (deprecated || deep?.archived === true) {
    const upgradeFixes = deprecated && f.installedKnown && f.deprecatedLatest === false && f.advisoriesLatest.state !== "found" && deep?.archived !== true;
    outcomes.push({ class: "Critical", recommendation: upgradeFixes ? "Upgrade" : fork ? "Adopt Fork" : "Migrate" });
  }

  // 2. Advisories on the installed version (the latest when the installed one is unknown).
  const adv = f.advisoriesInstalled;
  if (adv.state === "found") {
    const high = isHigh(adv.severity);
    if (f.installedKnown && f.advisoriesLatest.state === "none") outcomes.push({ class: high ? "Critical" : "Watch", recommendation: "Upgrade" });
    else if (f.installedKnown && f.advisoriesLatest.state === "unknown") outcomes.push({ class: high ? "Critical" : "Watch", recommendation: "Monitor" });
    else outcomes.push({ class: "Critical", recommendation: deep?.status === "dead" && fork ? "Adopt Fork" : goodDeep?.status === "alive" ? "Monitor" : "Migrate" });
  }

  // 3. A dead source repository.
  if (deep?.status === "dead") outcomes.push({ class: "Critical", recommendation: fork ? "Adopt Fork" : "Migrate" });

  if (outcomes.length > 0) {
    // The worst outcome wins, and the earlier rule wins a tie. Adding a concern can therefore never improve the result.
    return outcomes.reduce((best, o) => (CLASS_RANK[o.class] > CLASS_RANK[best.class] ? o : best));
  }

  // 4. Missing data that a clean verdict needs.
  if (f.registry !== "known" || f.deprecatedInstalled === null || adv.state === "unknown") return { class: "Unknown", recommendation: null };

  // 5. Finished.
  if (goodDeep?.status === "complete") return { class: "Finished-Stable", recommendation: "Keep" };

  // 6. Decay evidence or a single contributor.
  const decay = (f.daysSinceLatestRelease !== null && f.daysSinceLatestRelease >= DECAY_DAYS) || (f.maintainedScore !== null && f.maintainedScore < LOW_MAINTAINED);
  if (decay || deep?.singleContributor === true) return { class: "Watch", recommendation: "Monitor" };

  // 7. Alive.
  if (goodDeep?.status === "alive") return { class: "Healthy", recommendation: "Keep" };

  // 8. Registry data only.
  if (f.daysSinceLatestRelease === null) return { class: "Unknown", recommendation: null };
  if (f.daysSinceLatestRelease >= AGEING_DAYS) return { class: "Watch", recommendation: "Monitor" };
  return { class: "Healthy", recommendation: "Keep" };
}

/** Classifies one package. Total: every input gives a class, at least one reason, and one evidence item per reason. */
export function triage(facts: PackageFacts): Triage {
  const outcome = decide(facts);
  const { reasons, evidence } = collectReasons(facts);
  return { class: outcome.class, recommendation: outcome.recommendation, reasons, evidence, deepLabel: deepLabelOf(facts) };
}

/** How risky a package looks from fast data, for choosing which ones to deep-check. Higher is riskier. */
export function riskRank(t: Pick<Triage, "class">): number {
  return { Critical: 4, Watch: 3, Unknown: 2, Healthy: 1, "Finished-Stable": 0 }[t.class];
}
