# Design: Report layout

Status: built (2026-12-02). Mockups, from the first idea to the approved one, are in `docs/mockups/` (`plan-f4.html` is the approved one). Real screenshots are in `docs/screenshots/`. This file describes the code as it is, and the "Was" notes say what an earlier stage did.

## Page structure
- `ReportScreen.tsx` owns **one sticky bar**: the way back, the repository name, and two empty places. `DeathCertificate.tsx` fills them through a portal (`ReportBar.tsx`, `BarSlotsContext`): the status, score and date, and the jump buttons (`JumpBar`). The selected button follows the page with an IntersectionObserver, and a tap selects at once. On a phone the buttons scroll sideways. Without a bar around it (a unit test), the certificate shows the jump buttons where it is. _Was: a thin `aria-hidden` summary bar after the verdict, and a separate row of buttons._
- `DeathCertificate.tsx`: the hero (case file, three tiles, why the status is dead, share link), then `Group` rows. `Group.tsx` is a small spaced label over a row, not a panel. Rows are `grid grid-cols-2 xl:grid-cols-3 items-stretch`, so cards in a row are the same height and a phone shows two per row. The page area breaks out of the 896px column on screens 1280px and wider (`xl:-mx-36`).
- `SECTION_IDS` follows the page order: header, score, cause, signals, timeline, vitals, purpose, broke, steps, forks, ecosystem, plan, community, alternatives, evidence. Jump targets: `#report-hero`, `#group-panel-health`, `#group-panel-fix`, `#section-community`, `#section-ecosystem`, `#section-plan`, `#simulator`, `#section-alternatives`. Ecosystem and plan share a row, so only one of them can be selected by scrolling. A tap selects the right one.

## Cards and "Show more"
- `Section.tsx` frames a card: heading with an emoji badge, a dashed (light) or dotted (dark) line, the ghost guide (a pill, unless `guide={false}`), the content. Props: `compact`, `tone` (pastel fill, light mode only), `moreLabel` (the control's own name, "See the 7 parts").
- **Two ways to get a short version.** `own`: the content calls `useCardMore(n)` and decides what to show. `n` is the number it holds back, shown as "Show more (n)", and 0 means no number. `expandable`: the content is measured, and when it is taller than `previewHeight` (224px by default) it is cut and a fade shows. The cut part is `inert`. Measuring uses a ResizeObserver and a MutationObserver, because text that types itself in changes the content without changing its box once it is cut. With no layout (jsdom, no JavaScript) everything renders.
- **Short versions.** Status evidence: four one-line rows. Vital signs: four boxes. Broke, steps, evidence: the first two or three items (`MoreList.tsx`). Forks: three rows with a date pill. Alternatives: names and pills. Ecosystem: the scorecard and its first signal. Community: the recommendation. Timeline (`MoreFrame`): three events and the quiet line. Simulator (`MoreFrame`): five fixes and the result box. Score tile: the number and its label. Time tile: the date and the badges.
- **Open.** An open card drops its own column spans and takes the whole row (`col-span-full`), on every screen size. Inside it, lists lay out in columns.
- **One at a time.** `OpenCardContext` (in `DeathCertificate`) holds the id of the open card. A card with no provider around it keeps its own state. `MoreFrame` (for the timeline and the simulator, which are boxes and not sections) uses the same rule.
- **Held back until a card opens, still in the page:** the detail line of each status signal, each alternative's description, the time-of-death explanation (all `sr-only` until then), and the seven score parts, the undated timeline facts and method note, the ecosystem packages and the community "checked" notes (not drawn until then). The sampling notes under Vital signs stay in view.
- **Community open:** `CommunityFixes` shows the recommendation, then "Unmerged pull requests" and "Forks with code changes" as grids of cards (`grid-cols-2 lg:grid-cols-3`).
- **Phone.** No card folds. Two short cards per row, and "Show more" opens one card across the row. _Was: `collapsible` cards folded into bars at 767px and narrower, and a jump button opened the card it named (`OpenRequestContext`). Both are gone._

## Look
- `--frame-width` is 3px in light and 1px in dark. `--shadow-card` is a 6px hard black offset in light and `none` in dark. `--ink-shadow` is the shadow color.
- Light: black frames, square pastel icon badges, yellow ghost chips, pastel hero tiles (yellow, lavender, mint). Dark: flat dark violet cards with a thin violet frame, round badges, a dotted heading line, a violet glow on the page. Orange is only for the selected jump button, stamps, the "Show more" pills and list markers. Halloween scenery (cobwebs, bats, moon, pumpkins) is the existing `HalloweenScenery`.
- `IconBadge` shows an emoji, so it keeps its own colors. It is decoration (`aria-hidden`).
- The theme switch (`ThemeToggle`) is fixed at the bottom right of both pages.
- The hero score tile shows the score as a big number and the label as a pill. The arc is still in the page as an `sr-only` image with its name, and the full gauge (`Gauge` without `compact`) is unchanged.

## Not changed
No data, request, route, score rule or text of a ghost line. The ghost guide is left out of the score and cause tiles, and the case file carries the header line.

## Tests
Tests that counted every item or looked for a fold were changed with "Was / now" notes. They open a card first with `openCard()` (`test/dom.ts`). New tests: `Section.expandable.test.tsx` (cut, open, one at a time, column spans), `CommunityFixes.card.test.tsx`, `ReportBar.test.tsx`, `DeathCertificate.phone.test.tsx`.
