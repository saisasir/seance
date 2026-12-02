import type { VitalSigns } from "./schemas";
import { formatIsoDate } from "./format";
import { applyTicked, buildResult, SCENARIO_IDS, type ScenarioId, type SimulationResult } from "./simulator";
import type { ScoreInputs } from "./score";
// More scenarios for the resurrection simulator, and the "Remaining risks and next steps" list.
// Arithmetic on the published score rules, or a plain list built from collected data. Pure, no network.
// See .kiro/specs/simulator-scenarios. Nothing here changes the real score.
export const EXTRA_IDS = ["adopt-fork", "update-dependencies", "replace-deprecated"] as const;
export type ExtraScenarioId = (typeof EXTRA_IDS)[number];
/** Only the fields this file reads, so the full reports are accepted as they are. */
export type CommunityInput = {
  complete: boolean;
  findings: readonly { kind: "pull" | "fork"; dateKind: string; date: string | null; repoFullName: string }[];
};
export type EcosystemInput = {
  packages: readonly { system: string; name: string; advisoryCount: number | null; deprecated: boolean | null }[];
};
/** undefined: not loaded yet, so the scenarios that need it are not listed. "unavailable": it failed to load. */
export type SimulatorExtras = { ecosystem?: EcosystemInput | "unavailable"; community?: CommunityInput | "unavailable" };
export type ExtraScenario = {
  id: ExtraScenarioId;
  title: string;
  assumption: string;
  available: boolean;
  reason: string | null;
  /** "score": the same score rules run on a changed copy. "risk-only": no score input exists, so only the risk list changes. */
  kind: "score" | "risk-only";
};
const DAY_MS = 86_400_000;
const NO_SCORE = "This does not change the score. It removes these risks.";
const SYSTEM_NAMES: Record<string, string> = { NPM: "npm", PYPI: "PyPI", CARGO: "Cargo", GO: "Go", MAVEN: "Maven", NUGET: "NuGet", RUBYGEMS: "RubyGems" };
const systemName = (s: string) => SYSTEM_NAMES[s] ?? s.toLowerCase();
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
// ---- Fork ----
type ForkPick = { name: string; date: string; days: number };
/** The fork whose last commit by a person is newest. A fork dated only by its last push is not used. */
function bestFork(v: VitalSigns, community: CommunityInput): ForkPick | null {
  const fetched = Date.parse(v.fetchedAt);
  let best: ForkPick | null = null;
  for (const f of community.findings) {
    if (f.kind !== "fork" || f.dateKind !== "last-commit" || f.date === null) continue;
    const t = Date.parse(f.date);
    if (Number.isNaN(t) || t > fetched + DAY_MS) continue;
    const days = Math.max(0, Math.floor((fetched - t) / DAY_MS));
    if (best === null || days < best.days) best = { name: f.repoFullName, date: f.date, days };
  }
  return best;
}
function forkScenario(v: VitalSigns, community: CommunityInput | "unavailable"): ExtraScenario {
  const title = "Adopt a community fork";
  if (community === "unavailable") {
    return { id: "adopt-fork", title, kind: "score", available: false, assumption: "", reason: "The community fixes did not load, so Séance cannot tell whether a fork exists. Reload the page to try again." };
  }
  const fork = bestFork(v, community);
  const current = v.daysSinceLastActivity;
  if (fork === null) {
    const reason = community.complete
      ? "No community fork with a dated commit by a person was found."
      : "No such fork was found, but GitHub left part of the fork check unanswered, so one may exist that Séance did not see.";
    return { id: "adopt-fork", title, kind: "score", available: false, assumption: "", reason };
  }
  if (current !== null && fork.days >= current) {
    return { id: "adopt-fork", title, kind: "score", available: false, assumption: "", reason: "The newest fork commit by a person is not newer than the freshest activity here, so it would change nothing." };
  }
  return {
    id: "adopt-fork",
    title,
    kind: "score",
    available: true,
    reason: null,
    assumption: `Hypothetical: the project continues from ${fork.name}, whose last commit by a person was on ${formatIsoDate(fork.date)}. This does not say the fork is good or maintained.`,
  };
}
// ---- Registry evidence ----
type PackageEvidence = { found: string[]; unknown: string[] };
function advisoryEvidence(e: EcosystemInput): PackageEvidence {
  const found = e.packages.filter((p) => p.advisoryCount !== null && p.advisoryCount > 0).map((p) => `${systemName(p.system)} package ${p.name} (${plural(p.advisoryCount ?? 0, "advisory", "advisories")})`);
  const unknown = e.packages.filter((p) => p.advisoryCount === null).map((p) => `${systemName(p.system)} package ${p.name}`);
  return { found, unknown };
}
function deprecatedEvidence(e: EcosystemInput): PackageEvidence {
  const found = e.packages.filter((p) => p.deprecated === true).map((p) => `${systemName(p.system)} package ${p.name}`);
  const unknown = e.packages.filter((p) => p.deprecated === null).map((p) => `${systemName(p.system)} package ${p.name}`);
  return { found, unknown };
}
function riskOnlyScenario(
  id: "update-dependencies" | "replace-deprecated",
  eco: EcosystemInput | "unavailable",
): ExtraScenario {
  const title = id === "update-dependencies" ? "Update the dependencies" : "Replace deprecated libraries";
  const base = { id, title, kind: "risk-only" as const };
  if (eco === "unavailable") {
    return { ...base, available: false, assumption: "", reason: "The ecosystem record did not load, so advisories and deprecation are unknown. Reload the page to try again." };
  }
  const evidence = id === "update-dependencies" ? advisoryEvidence(eco) : deprecatedEvidence(eco);
  const what = id === "update-dependencies" ? "advisories" : "deprecation";
  if (evidence.found.length === 0) {
    return {
      ...base,
      available: false,
      assumption: "",
      reason:
        evidence.unknown.length > 0
          ? `Registry ${what} are unknown for ${evidence.unknown.join(", ")}, so there is nothing to remove yet.`
          : `Registry ${what}: none found in the packages Séance checked, so there is nothing to remove.`,
    };
  }
  const reads = id === "update-dependencies" ? "advisories listed for the latest version of" : "deprecation mark on";
  return {
    ...base,
    available: true,
    reason: null,
    assumption: `Hypothetical. ${NO_SCORE} Removes the ${reads} ${evidence.found.join("; ")}. Séance reads the published package, not this project's dependency list, so it cannot say which dependency causes this.`,
  };
}
/** The extra scenarios for the data that has arrived. A scenario whose data is still loading is not listed. */
export function extraScenariosFor(v: VitalSigns, extras: SimulatorExtras): ExtraScenario[] {
  const list: ExtraScenario[] = [];
  if (extras.community !== undefined) list.push(forkScenario(v, extras.community));
  if (extras.ecosystem !== undefined) {
    list.push(riskOnlyScenario("update-dependencies", extras.ecosystem));
    list.push(riskOnlyScenario("replace-deprecated", extras.ecosystem));
  }
  return list;
}
// ---- The simulation ----
export type ExtrasResult = SimulationResult & {
  /** Extra scenarios that edited an input. */
  extraApplied: ExtraScenarioId[];
  /** Risk-only scenarios that were ticked and are available. They changed no input. */
  riskCleared: ExtraScenarioId[];
  extraIgnored: { id: ExtraScenarioId; reason: string }[];
};
const isOld = (id: string): id is ScenarioId => (SCENARIO_IDS as readonly string[]).includes(id);
type Run = { result: ExtrasResult; inputs: ScoreInputs };
function run(v: VitalSigns, ticked: readonly (ScenarioId | ExtraScenarioId)[], extras: SimulatorExtras): Run {
  const done = applyTicked(v, ticked.filter(isOld));
  const list = new Map(extraScenariosFor(v, extras).map((s) => [s.id, s]));
  const extraApplied: ExtraScenarioId[] = [];
  const riskCleared: ExtraScenarioId[] = [];
  const extraIgnored: ExtrasResult["extraIgnored"] = [];
  let inputs = done.inputs;
  for (const id of EXTRA_IDS.filter((x) => ticked.includes(x))) {
    const s = list.get(id);
    if (!s || !s.available) {
      extraIgnored.push({ id, reason: s?.reason ?? "Its data has not loaded." });
    } else if (id === "adopt-fork" && extras.community && extras.community !== "unavailable") {
      const fork = bestFork(v, extras.community);
      if (fork) {
        // Never raises the days: the fork only counts when it is fresher than what the inputs hold.
        inputs = { ...inputs, daysSinceLastActivity: Math.min(inputs.daysSinceLastActivity ?? fork.days, fork.days) };
        extraApplied.push(id);
      }
    } else if (s.kind === "risk-only") {
      riskCleared.push(id);
    }
  }
  const result = { ...buildResult(v, { ...done, inputs }), extraApplied, riskCleared, extraIgnored };
  return { result, inputs };
}
/** The same score rules on a copy of the inputs with the ticked scenarios applied. The real score never changes. */
export function simulateWithExtras(v: VitalSigns, ticked: readonly (ScenarioId | ExtraScenarioId)[], extras: SimulatorExtras): ExtrasResult {
  return run(v, ticked, extras).result;
}
// ---- Remaining risks and next steps ----
export type RiskLine = { id: string; kind: "risk" | "unknown"; text: string; next: string };
export type RemainingRisks = {
  remaining: RiskLine[];
  /** Dependency risks that a ticked risk-only scenario removed, worded as hypothetical. */
  cleared: string[];
};
/** What is still true after the ticked scenarios, from the same inputs and the loaded data. A line appears only when its data says so. */
export function remainingRisks(v: VitalSigns, ticked: readonly (ScenarioId | ExtraScenarioId)[], extras: SimulatorExtras): RemainingRisks {
  const { result, inputs } = run(v, ticked, extras);
  const remaining: RiskLine[] = [];
  const cleared: string[] = [];
  const add = (id: string, kind: RiskLine["kind"], text: string, next: string) => remaining.push({ id, kind, text, next });
  if (inputs.archived) add("archived", "risk", "Still archived on GitHub, so it is read-only.", "Ask the owner to unarchive it, or work from a fork.");
  if (!inputs.hasLicense) add("license", "risk", "Still no license found by GitHub.", "Add a license file, or ask the owner to.");
  if (inputs.ciStatus === "failing") add("ci", "risk", "The CI on the default branch is still failing.", "Fix the failing run, then read the log of the next one.");
  else if (inputs.ciStatus === "unknown") add("ci", "unknown", "CI result: unknown. No finished run was found, or GitHub did not answer.", "Add a workflow, or check the Actions tab on GitHub.");
  if (inputs.percentUnansweredIssues === null) add("issues", "unknown", "Unanswered issues: unknown. No issue was sampled.", "Open the issue list and read the newest issues.");
  else if (inputs.percentUnansweredIssues > 0) {
    add("issues", "risk", `${Math.ceil(inputs.percentUnansweredIssues)}% of the latest ${plural(v.samples.issues, "sampled issue", "sampled issues")} still have no reply.`, "Reply to them or close the ones that no longer apply.");
  }
  if (inputs.backlog > 3) add("backlog", "risk", `${plural(inputs.backlog, "open issue or pull request is", "open issues and pull requests are")} still waiting.`, "Close, merge or label them until 3 or fewer are left.");
  if (inputs.daysSinceLastActivity === null) add("activity", "unknown", "The freshest activity: unknown.", "Open the commit list on GitHub and read the latest dates.");
  else if (inputs.daysSinceLastActivity > 180) {
    add("activity", "risk", `The freshest activity is ${plural(inputs.daysSinceLastActivity, "day", "days")} old.`, "Ship a commit or a release, or look at the living forks.");
  }
  // Registry data. The ecosystem record covers the published packages, not the repository's own dependency list.
  const eco = extras.ecosystem;
  if (eco === undefined || eco === "unavailable") {
    add(
      "registry",
      "unknown",
      `Security advisories and deprecation: unknown. The ecosystem record ${eco === undefined ? "has not loaded" : "did not load"}.`,
      "Open the ecosystem record, or run your package manager's audit command.",
    );
  } else {
    const advisories = advisoryEvidence(eco);
    const deprecated = deprecatedEvidence(eco);
    const upTicked = result.riskCleared.includes("update-dependencies");
    const repTicked = result.riskCleared.includes("replace-deprecated");
    if (advisories.found.length > 0) {
      const text = `Known security advisories in the latest version: ${advisories.found.join("; ")}.`;
      if (upTicked) cleared.push(`Hypothetically cleared: ${text}`);
      else add("advisories", "risk", text, "Update or patch the package, then run your package manager's audit command.");
    }
    if (advisories.unknown.length > 0) {
      add("advisories-unknown", "unknown", `Security advisories: unknown for ${advisories.unknown.join(", ")}. deps.dev did not answer for them.`, "Check the package page on its registry.");
    }
    if (deprecated.found.length > 0) {
      const text = `Marked deprecated on its registry: ${deprecated.found.join("; ")}.`;
      if (repTicked) cleared.push(`Hypothetically cleared: ${text}`);
      else add("deprecated", "risk", text, "Read the deprecation notice and plan the replacement.");
    }
    if (deprecated.unknown.length > 0) {
      add("deprecated-unknown", "unknown", `Deprecation: unknown for ${deprecated.unknown.join(", ")}. deps.dev did not answer for them.`, "Check the package page on its registry.");
    }
  }
  add("test-coverage", "unknown", "Test coverage: not measured. Séance does not measure it.", "Run the project's tests yourself before you rely on it.");
  return { remaining, cleared };
}
