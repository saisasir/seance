# Design: Report layout (Plan E)

`DeathCertificate.tsx` lays out the same sections as before in a new order. `Section.tsx` gets `className` and `compact`. `GhostGuide.tsx` gets `compact`.

- The page area breaks out of the 896px column by 96px on each side at 1280px and wider (`xl:-mx-24`), and only there.
- `SECTION_IDS` now follows the page order: header, score, cause, signals, timeline, vitals, purpose, broke, steps, forks, community, ecosystem, plan, alternatives, evidence. The heading order in the tests changed with it.
- The score and the cause moved into the header section, next to the case file. They keep their own `<section>` and heading, so assistive technology still finds them.
- The score parts sit in a native `<details>` under the gauge, so they work without JavaScript.
- The jump buttons are plain in-page links to `#section-*` and `#simulator`.
- The stage 1 mockups and the real-theme screenshots are in `docs/mockups/`.

## Not changed
No data, request, route, score rule or text of a ghost line.

## As built: stages 2 and 3

- **Show all:** status evidence shows 4 signals and vital signs show 6, the rest in a native `<details>` with "Show all (N)". The sampling notes stay in view, because they say what the numbers cannot show.
- **Phone:** a card with `collapsible` folds into a bar at 767px and narrower, and opens with a tap. Score, cause and resurrection steps stay open. The server renders every card open, so nothing is hidden without JavaScript. The folded content stays in the page, only `hidden`.
- **Jump buttons open folded cards** through `OpenRequestContext`. A second click opens the card again after the reader folded it.
- **Summary bar:** a thin copy of the status, score and date that shows after the verdict scrolls out of view. It is `aria-hidden`, because it only repeats the page.
- **Not folded on a phone:** the project timeline and the simulator are cards of their own, not sections. They stay open.