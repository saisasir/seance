# Design: Rebirth prompt generator and workflow map

## Files

| File | Role |
| --- | --- |
| `src/lib/rebirth/stages.ts` | The eight stages, five condition labels, reuse recommendations and six score dimensions. Static data. |
| `src/lib/rebirth/prompt.ts` | `buildRebirthPrompt(vitals)`: pure, returns `{ filename, markdown }`. |
| `src/lib/rebirthCopy.ts` | Coroner-voice page text and error messages. |
| `src/components/rebirth/useRebirth.ts` | Loads vitals through `POST /api/vitals` and builds the prompt. |
| `src/components/rebirth/RebirthScreen.tsx` | The page. |
| `src/components/rebirth/PromptPreview.tsx` | Preview, Copy and Download. |
| `src/components/rebirth/WorkflowMap.tsx` | The map: view switch, tour, scene card, stage detail. |
| `src/app/rebirth/page.tsx` | The route. |

No server code changes. The page reuses `/api/vitals`, so it uses that route's rate limiter (10 a minute per IP) and the 10-minute vitals cache shared with the report.

## Prompt

Sections: header and how to use, A repository context, B mission, C condition assessment, D archaeology, E asset extraction, F modern problem research, G opportunity proposals, H Rebirth score, I product blueprint, J final report format, K safety rules. The safety rules come before the work so the external agent reads them first.

Verified facts come from `VitalSigns` only. Tailoring is a list of small rules, each returning extra lines for one fact.

## Description safety

`cleanDescription` removes control characters and Unicode direction marks, turns backticks and tildes into apostrophes, collapses whitespace to one line and cuts at 300 characters. The result sits in a fenced block with an "untrusted data" label.

## Map

The page holds `selected` stage state. Stage buttons form a `role="tablist"`-free list of buttons with `aria-pressed` and `aria-controls`, and arrow keys move focus. The detail panel is a `region` labelled by the selected stage. A CSS reveal (opacity and a short translate, staggered) runs once; `useReducedMotion` turns the classes off. Below the `md` breakpoint the layout is a single column. The map's example nodes carry the text "example kind", never a name.

## Map files

| File | Role |
| --- | --- |
| `src/components/rebirth/workflow/kit.tsx` | Drawing helpers: delay styles, tombstone and hexagon shapes, the travelling dot, the 640 by 340 frame. |
| `src/components/rebirth/workflow/scenes.tsx` | One drawing per stage, except scoring. Every node is an example kind. |
| `src/components/rebirth/workflow/ScoringScene.tsx` | Stage 7: the six weights as clickable segments. Weights, not scores. |
| `src/components/rebirth/workflow/GhostTrack.tsx` | The tab track and the gliding ghost guide. |
| `src/components/rebirth/workflow/Lanes.tsx` | The who-does-what view. |
| `src/components/rebirth/rebirth.css` | Map styles on the app's colour tokens. `.rb-calm` turns every animation off. |

Stage titles, short labels, who does each stage, ghost lines and score weights all come from `src/lib/rebirth/stages.ts`, so the prompt and the map cannot drift apart. The first mockup for this design is `docs/mockups/rebirth-journey.html`.

## Real data in the prompt and the map

`src/lib/rebirth/prompt.ts` takes `VitalSigns` plus an optional `dependencies` report (`PromptExtras`). Beyond the GitHub facts it states commits per year, open issues and pull requests, the oldest open pull request, the share of newest issues with no reply, the latest merged pull request and the latest activity. Three blocks hold text written by strangers, each fenced and labelled untrusted: the README excerpt (cleaned of tags and comments, at most 1,500 characters and 40 lines), the newest issue titles (at most 8, 100 characters each) and the package names (at most 25). `cleanInline` and `cleanBlock` remove fence characters, control characters and direction marks, so no text can close its block.

`src/components/rebirth/useRebirth.ts` loads the facts, then asks `POST /api/report/dependencies`. That second request is optional. If it fails, the page says so and the prompt says "Séance did not read the dependency files." Generate stays off until the second request settles.

`src/lib/rebirth/realFacts.ts` is pure. It turns the same data into the exact words the map shows in stages 1 to 3, and returns nulls when nothing is loaded so the map falls back to its example boxes. Stages 4 to 8 never read it.
