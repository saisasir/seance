// Page text for /rebirth, in the coroner voice (.kiro/steering/voice.md). Jokes go in headings and ghost lines.
// Facts stay plain. Every message says what happened and what to do next.
import { ERROR_COPY, type UiErrorCode } from "./copy";

export const REBIRTH_TITLE = "Rebirth";
export const REBIRTH_TAGLINE =
  "Pick one dead repository. Séance writes the brief for an AI coding agent that digs for parts worth reusing.";
export const REBIRTH_PAGE_TITLE = "Rebirth | Séance";
export const REBIRTH_PAGE_DESCRIPTION = "Generate a repository-specific prompt that asks an AI agent how an old project's engineering could be reused.";

export const REBIRTH_BACK = "Back to the front door";
export const REBIRTH_INTAKE_TAB = "Rebirth intake";
export const REBIRTH_INTAKE_HEADING = "Choose a repository";
export const REBIRTH_URL_LABEL = "GitHub repository URL";
export const REBIRTH_URL_HINT = "One public repository. Séance reads its public GitHub facts, nothing else.";
export const REBIRTH_LOAD = "Load repository";
export const REBIRTH_LOADING = "Summoning the spirit...";
export const REBIRTH_LOADING_ANNOUNCEMENT = "Summoning the spirit. Loading the repository facts.";
export const REBIRTH_EMPTY_URL = "The case file is blank. Paste a GitHub repository URL, then press Load repository.";

export const GHOST_INTAKE = "Choose one body, and I will read only what GitHub shows.";
export const GHOST_FACTS = "These are the facts I could verify, and nothing more.";
export const GHOST_PROMPT = "The brief is ready, and the digging is for your agent.";

export const FACTS_HEADING = "Verified facts";
export const FACTS_NOTE = "Fetched from GitHub. Stars and forks are current counts, not history. Unknown means GitHub did not say.";
export const FACTS_STATUS_NOTE = "Séance's rules read this repository as a starting hypothesis. The prompt asks the AI to check it.";

export const GENERATE = "Generate Rebirth Prompt";
export const DEPS_LOADING = "Reading the dependency files...";
export const DEPS_FAILED = "The dependency files could not be read. The prompt will say so. Load the repository again to retry.";
export const DEPS_READ = "Read the root dependency files. Their package names go into the prompt.";
export const PROMPT_HEADING = "Your Rebirth prompt";
export const PROMPT_NOTE =
  "Give this to an AI coding agent. Séance has not run the investigation and found nothing yet. Read the license of anything before you reuse it.";
export const PROMPT_PREVIEW_LABEL = "Markdown preview of the Rebirth prompt";
export const COPY_PROMPT = "Copy prompt";
export const COPIED = "Copied to the clipboard.";
export const COPY_FAILED = "The clipboard refused. Use Download .md instead, or select the text and copy it yourself.";
export const DOWNLOAD_PROMPT = "Download .md";

export const MAP_HEADING = "Workflow preview";
export const MAP_NOTE =
  "This map shows what the prompt asks an external AI to do. Séance has not run this analysis, and nothing here is a finding.";

export const MAP_TAB = "Workflow map";
export const MAP_PLANNED_LABEL = "Planned workflow. Séance has not run this stage.";
export const MAP_NO_RESULT = "Executed result: none. Séance has received no result from an external AI.";
export const MAP_NO_REPO = "No repository chosen yet. Load one above and its verified facts appear here.";
export const MAP_STAGES_LABEL = "Workflow stages";
export const MAP_KINDS_NOTE = "Kinds of things to look for. These are examples, not findings.";
export const MAP_SCORE_NOTE = "The weights are the scoring plan. Séance shows no scores. Scores exist only in a report that an external AI writes.";
export const MAP_DIAGRAM_DESCRIPTION =
  "Diagram of the planned workflow. A selected repository leads to example kinds of reusable assets. Supported connections join assets to example modern problems, and one example connection is rejected for lacking a technical link. The matches go to a score with confidence and blockers, then to a product blueprint. Every node is an example of what to look for, not a finding.";
export const MAP_REJECTED_LABEL = "Rejected: no technical link";
export const MAP_SUPPORTED_LABEL = "Supported connection";
export const MAP_VIEW_LABEL = "Map view";
export const MAP_VIEW_JOURNEY = "Journey";
export const MAP_VIEW_LANES = "Who does what";
export const MAP_KEY_LABEL = "Colour key";
export const MAP_KEY_SEANCE = "Séance does it";
export const MAP_KEY_AI = "The external AI agent does it";
export const MAP_KEY_YOU = "You, or a warning";
export const MAP_BACK = "Back";
export const MAP_NEXT = "Next";
export const MAP_REPLAY = "Replay";
export const MAP_REPLAY_LABEL = "Replay this scene";
export const MAP_TOUR = "Guided tour";
export const MAP_TOUR_PAUSE = "Pause tour";
export const MAP_SWIPE = "Swipe sideways to see the whole picture.";
export const mapTourNote = (step: number, total: number): string => `Step ${step} of ${total}. The tour explains each stage. It runs nothing.`;
export const mapLiveText = (step: number, total: number, title: string): string => `Stage ${step} of ${total}: ${title}. Planned, not run.`;
export const LANES_ROWS = ["You", "Séance", "External AI agent"] as const;
export const LANES_CUT = "Séance's part ends at the prompt.";
export const LANES_BELOW = "Everything below this line happens outside Séance.";
export const LANES_NOTES = [
  { title: "Séance does", body: "Validates the URL, reads public GitHub facts through the existing vitals route, and builds the prompt from verified facts only." },
  { title: "The AI agent does", body: "The investigation in stages 2 to 8. It reads the code, researches, matches, scores and drafts the blueprint." },
  { title: "You do", body: "Choose the repository, hand over the prompt, then check the evidence, the license and the risks yourself." },
  { title: "Not integrated yet", body: "Séance receives nothing back. If a future version shows real results, they would be labelled as executed, with their source." },
] as const;
/** The plain message for an error: what happened, then what to do next. */
export function rebirthError(code: UiErrorCode): string {
  const copy = ERROR_COPY[code];
  return `${copy.headline} ${copy.happened} ${copy.nextStep}`;
}
