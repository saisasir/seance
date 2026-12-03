# Requirements: Rebirth prompt generator and workflow map

Adds one page, `/rebirth`, with two features. It adds no account, no database, no background job, no new outside host, no new npm package and no new API route. It does not change `/api/autopsy`, the status rules, the Revival Score or any report section.

1. **Rebirth prompt generator.** The user enters one public GitHub repository URL. Séance loads the repository's verified facts through the existing `POST /api/vitals`, and the names in its root dependency files through the existing `POST /api/report/dependencies`, and builds a Markdown prompt for an external AI coding agent. The user previews, copies and downloads it.
2. **Rebirth workflow map.** An interactive map of the eight stages the prompt asks the external agent to follow.

Séance does not run the investigation. It never claims to.

## Honesty rules

- The prompt lists only facts Séance verified (the fields of `VitalSigns`). A field GitHub did not give reads "Unknown". The prompt never states a historical popularity, an abandonment reason, an architecture, a module, an algorithm or a license permission.
- The language list, the directory tree and the source code are not read by Séance. The prompt does not list them as facts. It tells the external agent to inspect them. The README excerpt, the recent issue titles and the package names from the root dependency file are text written by strangers: they sit in fenced blocks labelled untrusted data, cleaned, and cut to a fixed length (README 1,500 characters, 8 issue titles, 25 package names).
- Stars and forks are labelled current counts.
- Séance's own status (alive, complete, dead) is labelled a rule-based starting hypothesis. A quiet repository is never called abandoned on that evidence alone.
- The repository description is written by a stranger. It sits in a fenced block, labelled untrusted data, with backticks, tildes, control characters and direction marks removed, and is cut to 300 characters.
- A repository with no license, or one GitHub could not identify, is flagged as a reuse blocker until a human reads the license.
- The map shows a planned workflow. It has no field for a finding, a score value, a progress state or a completion state. It is labelled a workflow preview and says Séance has not run the analysis.

## Requirement 1: Prompt generator

1. The page SHALL accept a repository URL and validate it with `parseRepoUrl`, the same parser the server uses. A bad URL gets the existing coroner-voice message and no request is sent.
2. WHEN the URL is valid THEN the page SHALL call `POST /api/vitals` and validate the answer with `vitalSignsSchema`. It SHALL show a preview of the verified facts.
3. `buildRebirthPrompt(vitals)` SHALL be a pure function. The same input gives the same output. It SHALL return a Markdown string and a filename.
4. The filename SHALL be `seance-rebirth-prompt-<owner>-<repo>.md`, with every character outside `A-Z a-z 0-9 . _ -` replaced by `-`.
5. The Markdown SHALL contain sections A to J: repository context, mission, condition assessment, archaeology, asset extraction, modern problem research, opportunity proposals, Rebirth score, product blueprint, final report format. It SHALL also contain a safety section.
6. The prompt SHALL be tailored: it changes with the archived state, the license state, the renamed and fork facts, the README "moved" or "deprecated" signal, the status, the commit trend, the CI state and the signals GitHub did not answer.
7. The score section SHALL list the six dimensions and their weights from the same definition the map uses. Historical popularity SHALL NOT be a dimension.
8. The page SHALL offer Copy and Download. Both use the generated text unchanged.
9. Every failure (offline, not found, rate limited, GitHub limit, server error) SHALL say what happened and what to do next.
10. The prompt SHALL state this repository's measured activity: commits by people per year, open issues and pull requests, the oldest open pull request, the share of newest issues with no reply, the latest merged pull request and the most recent sign of activity. A missing value reads "Unknown", never zero.
11. After the facts load, the page SHALL ask the existing `POST /api/report/dependencies` for the root dependency files. This is optional and fails soft: Generate waits for the answer, and if the files could not be read the page says so and the prompt says "Séance did not read the dependency files."

## Requirement 2: Workflow map

1. The map SHALL show the eight stages as a track of tabs, in this order: Repository Selected, Repository Condition Assessment, Repository Archaeology, Reusable Asset Extraction, Modern Problem Research, Opportunity Matching, Scoring and Feasibility, Product Blueprint.
2. The stage titles, the five condition labels, the reuse recommendations and the six score dimensions SHALL come from one definition, `src/lib/rebirth/stages.ts`, which the prompt builder also reads.
3. Each stage SHALL be a real button. Selecting one opens a picture of the stage and its explanation, expected inputs, expected outputs and rules. Arrow keys, Home and End move between stages. A ghost guide floats above the selected stage and says its one line (at most 15 words), and the same line shows below the track on a narrow screen.
3a. A guided tour SHALL step through the stages with Back, Next and an auto-advance button, and a Replay button SHALL replay the scene. The tour explains stages and runs nothing. It SHALL never auto-advance when the reader asks for less motion, and its timer SHALL NOT be labelled as analysis progress.
3b. A second view, "Who does what", SHALL show three lanes (You, Séance, External AI agent), where Séance's part ends, and that Séance receives nothing back. A stage chip in it SHALL open that stage in the journey.
4. The map SHALL be labelled "Workflow preview" and SHALL say it shows what the prompt asks an external AI to do, and that Séance has not run it.
5. The map SHALL NOT show a progress bar, a completed state, an AI finding, an asset name, a problem name or a score value. With no repository loaded, every node is an example kind. With a repository loaded, stages 1 to 3 SHALL show what Séance itself measured or read for it (the six GitHub facts, the six kinds of evidence with this repository's values and Séance's own rule-based reading labelled a starting hypothesis, and what Séance read in each place an archaeologist looks, including "not read by Séance" for the folder tree and source code). Stages 4 to 8 are the external AI's work and SHALL never show a real value.
6. Animation SHALL be one-time reveals, with a few quiet loops (travelling dots, dashed lines that march, a flickering unverified kind). With reduced motion every animation and every travelling dot SHALL be left out and the final picture SHALL show at once.
7. On a narrow screen the map SHALL be a vertical list. Every stage's text SHALL be reachable by a screen reader.
8. The look SHALL use the existing palette plus two tokens: teal for Séance, and cobalt (violet at night) for the external AI, so the AI is not violet in the light theme. Rust marks the reader or a warning. It SHALL NOT use the yellow marker colour as its main accent.

## Correctness properties

- **P1:** The filename only contains `A-Z a-z 0-9 . _ -` and ends in `.md`, for any valid owner and repo.
- **P2:** For any description, the description appears only inside its fence, and the fence is never closed by the description.
- **P3:** The prompt never contains a fact that is not in the input. A null date reads "Unknown".
- **P4:** A repository with no license, or an unidentified one, always gets the reuse-blocker warning.
- **P5:** The score weights sum to 100, and no dimension is about popularity.
- **P6:** The same input gives the same output.
- **P7:** The stage definition has eight stages and no field that can hold a finding, a score value or a progress state.

## Limits

- One repository at a time. No discovery across repositories.
- The prompt is a proposal for research. It is not legal advice or a promise of product success.
