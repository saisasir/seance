// The one definition of the rebirth workflow. The prompt builder (prompt.ts) and the workflow map (WorkflowMap.tsx)
// both read it, so their words cannot drift apart. It is static: it has no field that can hold a finding, a score value,
// a progress state or a completion state, on purpose (.kiro/specs/rebirth-prompt, P7).

export const REBIRTH_STAGE_IDS = [
  "selected",
  "condition",
  "archaeology",
  "assets",
  "research",
  "matching",
  "scoring",
  "blueprint",
] as const;
export type RebirthStageId = (typeof REBIRTH_STAGE_IDS)[number];

export type RebirthStage = {
  readonly id: RebirthStageId;
  /** 1 to 8, the order of the workflow. */
  readonly number: number;
  readonly title: string;
  /** A one-word label for the stage track. */
  readonly short: string;
  /** Who does this stage: Séance (stage 1 only) or the external AI. */
  readonly by: "seance" | "ai";
  /** The ghost guide's one line for this stage. At most 15 words. */
  readonly ghost: string;
  /** What the external AI is asked to do here. */
  readonly summary: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  /** Rules the external AI must follow in this stage. */
  readonly rules: readonly string[];
  /** Kinds of things to look for. Never names from a real repository. */
  readonly exampleKinds: readonly string[];
};

export const REBIRTH_STAGES: readonly RebirthStage[] = [
  {
    id: "selected",
    number: 1,
    title: "Repository Selected",
    short: "Select",
    by: "seance",
    ghost: "One body on the slab, and we only dissect what you chose.",
    summary: "You give one public GitHub repository. Séance reads the facts it can verify and puts them in the prompt.",
    inputs: ["One public GitHub repository URL"],
    outputs: ["The repository name and canonical link", "Verified facts from GitHub, with Unknown where GitHub gave nothing"],
    rules: ["Only facts Séance verified go in as facts.", "Anything else is left for the external AI to investigate and cite."],
    exampleKinds: ["The selected repository"],
  },
  {
    id: "condition",
    number: 2,
    title: "Repository Condition Assessment",
    short: "Condition",
    by: "ai",
    ghost: "Quiet is not dead, so show the evidence before the verdict.",
    summary: "Decide whether the repository is abandoned, inactive, finished or stable, underutilized, or unknown, and say why.",
    inputs: ["Verified repository facts", "Commit, release, issue and pull request history", "README and maintenance notes"],
    outputs: ["One condition label with its evidence", "What would change the label"],
    rules: [
      "Inactivity is not proof of abandonment. A finished project can be quiet.",
      "Every label needs evidence. With too little evidence the label is Unknown.",
    ],
    exampleKinds: ["Commit and release history", "Maintainer and contributor activity", "Open issues and pull requests", "Archived state", "Signs the project is simply complete"],
  },
  {
    id: "archaeology",
    number: 3,
    title: "Repository Archaeology",
    short: "Archaeology",
    by: "ai",
    ghost: "Dig where the code is, not through every file.",
    summary: "Read the repository's structure and its important code, within a sensible budget, to learn what it really does.",
    inputs: ["README and documentation", "Directory structure", "Source files and manifests", "Tests, CI and build files", "Commit history and releases"],
    outputs: ["A profile: purpose, architecture, stack, core modules, public interfaces", "A list of files that could not be inspected"],
    rules: [
      "Read what is relevant, not everything.",
      "Never run repository code and never install its dependencies.",
      "Say plainly which files could not be inspected.",
    ],
    exampleKinds: ["README and docs", "Directory layout", "Important modules", "Classes, functions and algorithms", "APIs and interfaces", "Dependency manifests"],
  },
  {
    id: "assets",
    number: 4,
    title: "Reusable Asset Extraction",
    short: "Extract",
    by: "ai",
    ghost: "Name what survives, with a file path as proof.",
    summary: "List the engineering that could be reused: code, algorithms, modules, architecture, workflows and ideas.",
    inputs: ["The archaeology profile", "The source files that were inspected"],
    outputs: ["An inventory of assets with exact paths and symbols", "A reuse recommendation and a license note for each"],
    rules: [
      "Every asset cites an exact file path and symbol it actually inspected.",
      "A path, symbol or snippet that was not seen is not written down. Mark the asset unverified instead.",
      "Separate verified evidence from hypotheses.",
    ],
    exampleKinds: ["Reusable source code", "Algorithms", "Architecture patterns", "Interfaces", "Data models", "Workflows", "Ideas only"],
  },
  {
    id: "research",
    number: 5,
    title: "Modern Problem Research",
    short: "Research",
    by: "ai",
    ghost: "Today's problems need sources and dates, not vibes.",
    summary: "Look for current engineering problems that these assets could help with.",
    inputs: ["The asset inventory", "Reliable current sources the external AI can reach"],
    outputs: ["Problems with a source link and a date each", "Facts kept apart from the AI's own analysis"],
    rules: [
      "A current claim needs a source and a date.",
      "Trends are examples, not required matches. Agentic AI, search and retrieval, developer tools, security, infrastructure, data engineering and automation may or may not fit.",
      "With no reliable source, say the research is limited.",
    ],
    exampleKinds: ["A current engineering problem", "A source and its date", "Existing products", "An unsolved technical challenge"],
  },
  {
    id: "matching",
    number: 6,
    title: "Opportunity Matching",
    short: "Match",
    by: "ai",
    ghost: "A match needs a real asset on one side, so reject the rest.",
    summary: "Connect real assets to real problems. Reject any match that has no technical link.",
    inputs: ["The asset inventory", "The researched problems"],
    outputs: ["Up to five opportunities, strongest first", "A reason for each connection, or the statement that no convincing match exists"],
    rules: [
      "Every match names the asset it uses and why the connection makes technical sense.",
      "Do not force a match. One defensible opportunity beats five guesses.",
      "If nothing fits, say so.",
    ],
    exampleKinds: ["An asset", "A modern problem", "A supported connection between them", "A rejected connection"],
  },
  {
    id: "scoring",
    number: 7,
    title: "Scoring and Feasibility",
    short: "Score",
    by: "ai",
    ghost: "Six measures, shown separately, and unknown is never good news.",
    summary: "Score each opportunity on six weighted dimensions, then judge license, security and compatibility on their own.",
    inputs: ["Each opportunity with its evidence", "License, dependency and security findings"],
    outputs: ["A score per dimension with its reason", "An overall score, a separate confidence, a list of unknowns, and any blockers"],
    rules: [
      "Historical popularity is not a dimension and adds nothing to the score.",
      "Missing evidence is never counted as a positive.",
      "A license or security blocker can rule out direct reuse whatever the score.",
    ],
    exampleKinds: ["Six score dimensions", "Confidence", "Unknowns", "License concerns", "Security blockers"],
  },
  {
    id: "blueprint",
    number: 8,
    title: "Product Blueprint",
    short: "Blueprint",
    by: "ai",
    ghost: "Build plan for the strongest idea, with old facts and new designs kept apart.",
    summary: "For the strongest opportunity, assemble a product concept, architecture, stack, MVP, milestones and risks.",
    inputs: ["The top-ranked opportunity", "Its assets, score, unknowns and warnings"],
    outputs: ["A blueprint that separates existing repository facts from new design decisions", "The final report"],
    rules: [
      "Mark what comes from the repository and what is newly proposed.",
      "State the MVP scope and what is not in it.",
      "List the risks, assumptions and open questions.",
    ],
    exampleKinds: ["Product concept", "Architecture", "Technology stack", "MVP scope", "Milestones", "Risks"],
  },
];

/** The five labels the external AI picks from for the repository's condition. */
export const CONDITION_LABELS = ["Abandoned", "Inactive", "Finished / Stable", "Underutilized", "Unknown"] as const;

/** The five reuse recommendations for each asset. */
export const REUSE_RECOMMENDATIONS = [
  "Direct reuse",
  "Adapt / refactor",
  "Reimplement the idea",
  "Architecture reference only",
  "Not suitable",
] as const;

export type ScoreDimension = { readonly id: string; readonly label: string; readonly weight: number; readonly asks: string };

/** The six Rebirth score dimensions. The weights add up to 100. Historical popularity is deliberately absent. */
export const SCORE_DIMENSIONS: readonly ScoreDimension[] = [
  { id: "reusability", label: "Technical reusability", weight: 25, asks: "How much of the code or design can be reused with little change?" },
  { id: "relevance", label: "Modern problem relevance", weight: 20, asks: "How real and current is the problem it would solve, according to dated sources?" },
  { id: "feasibility", label: "Implementation feasibility", weight: 20, asks: "How practical is it to build the first version?" },
  { id: "value", label: "Original engineering value", weight: 15, asks: "How hard would this engineering be to build again from nothing?" },
  { id: "maintenance", label: "Maintenance and compatibility", weight: 10, asks: "Do the dependencies, runtime and APIs still work today?" },
  { id: "license", label: "License and security suitability", weight: 10, asks: "Is reuse allowed, and is the code free of serious security problems?" },
];

export function stageById(id: RebirthStageId): RebirthStage {
  const stage = REBIRTH_STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`Unknown rebirth stage: ${id}`);
  return stage;
}
