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
## Plan G: the F4 look (as built)
Mockups: `docs/mockups/plan-f4.html` (light and dark, with scrolled screenshots).
- **One bar.** `ReportScreen` owns a sticky bar with the back link, the repo name, and two places that the certificate fills through a portal (`ReportBar.tsx`): the status, score and date, and the jump buttons. The selected button follows the page (IntersectionObserver) and a tap selects at once. This replaces the thin summary bar.
- **Order, same in both modes.** Overview (case file + three tiles + why the status is dead), Health, The fix, People & packages (forks, ecosystem, recovery plan, then the wide Community card), Tools (timeline, simulator), More (alternatives, evidence). `SECTION_IDS` follows it.
- **Groups are labels**, not panels (`Group.tsx`): a small spaced title over a row of cards.
- **Show more.** A card marked `expandable` shows about 14rem of content when it is longer, with a highlighted "Show more". It opens across the whole grid row (`md:col-span-full`) and "Show less" closes it. Cut-off content stays in the page but is `inert`, so a keyboard never lands on a hidden link. The server and a browser with no layout render everything. On a phone the existing fold does this job. Status evidence and Vital signs keep their own "Show all (N)" fold, styled as the same pill.
- **Dark mode.** `--frame-width` is 3px in light and 1px in dark. Dark cards are flat dark violet with a thin violet line and no shadow. Icon badges are round with a violet line. Orange stays on the selected button, stamps, the Show more pill and list markers. Light mode has pastel tiles and badges.
- **Switch.** The theme switch is fixed at the bottom right.

### Plan G, second pass: each card chooses its own short version
- A card marked `own` (Section) lets its content decide what the short version is. The content calls `useCardMore(n)` with the number of things it holds back, and the card shows "Show more (n)". With no card around it (a unit test), the content shows everything. Cards that cannot choose (`expandable`) are cut at a height and their cut-off part is `inert`.
- Short versions: Status evidence is four one-line rows; Vital signs is four boxes; broke, steps and evidence show the first two or three items; forks show three rows with a date pill; alternatives show names and pills; the ecosystem card shows the scorecard and its first signal; the timeline shows three events and the quiet line; the simulator shows five fixes.
- Opened, a card drops its own column spans and takes the whole row (`md:col-span-full`).
- Community: closed, it shows the recommendation. Open, it shows the recommendation, the unmerged pull requests and the forks side by side in three boxes.
- Held back until a card opens: the per-signal detail text in Status evidence (still read by a screen reader), the description of each alternative, the undated timeline facts and method, the ecosystem packages, the fork explanation, and the community "checked" notes. The sampling notes under Vital signs stay in view.
- Light mode uses ink-black frames with a 6px hard shadow, square pastel icon badges and yellow ghost chips, as in the mockup.

- One card is open at a time: opening a card closes the other (OpenCardContext). On a phone the card grids have two columns, and an open card takes the whole row.
- Community open: the recommendation, then the pull requests and the forks as cards in rows (three to a row on a wide screen, two on a phone).

- Rows of cards are the same height (items-stretch). The hero tiles are compact: the score as a big number with a label pill, no ghost guide in the score and cause tiles (the case file carries the header line).
- A phone no longer folds cards into bars. It shows two short cards per row, and Show more opens one card across the row.

- The three hero tiles (score, cause, time of death) are one group: opening one closes the others. The score tile's control is named "See the 7 parts", and the time tile holds its explanation until it opens.
- The simulator result is a box: a line, the two scores as large numbers (30 to 60), the points gained and the new label, and the left-out note. The full sentence stays in the page for a screen reader.
