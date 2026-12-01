# Requirements: Report layout (Plan E)

## Problem
The report was one long column of about 9,000px. Most readers stop scrolling early, so the best parts (community fixes, the ecosystem record, the recovery plan) went unseen. The layout must show the verdict on the first screen and the whole report in about two to three screens on a desktop, without hiding any fact.

## Rules that do not change
- Every "unknown", every incomplete-data note and every ghost guide line stays. A card never hides that something is missing.
- The ghost guide speaks one sentence of at most 15 words per section.
- Two pages only. No new request, no new data, no new package. This is a change of layout.
- Both color modes keep their theme: parchment and graph paper in light mode, the Halloween night in dark mode.
- Headings stay in a logical order. Everything is reachable by keyboard, and no information is shown by color alone.

## Requirements
1. **Verdict first.** The top of the report SHALL show, together: the case file (name, years, status stamp), the Revival Score, the cause of death (when there are coroner's notes), the time of death with its evidence and confidence, and the reasons for the status.
2. **Cards in groups.** The remaining sections SHALL sit in groups of cards side by side: health (status evidence, commits per year, vital signs), the fix (what it was meant to do, what broke it, resurrection steps), people and packages (living forks, community fixes, ecosystem record), tools (the timeline of dated facts and, for a dead project, the simulator), then the recovery plan, then alternatives and evidence.
3. **Three screen sizes.** A group SHALL show three cards in a row at 1280px and wider, two at 768px and wider, and one on a phone, always in the same order.
4. **Folded detail.** The seven score parts SHALL be folded under the gauge, and a long list SHALL show its first items with a control that shows the rest. The number of items is stated on the control.
5. **Jump buttons.** A labelled navigation SHALL link to the groups. A link SHALL point to an element that exists on the page. A group that does not exist (the fix without coroner's notes, the simulator for a project that is not dead) SHALL have no link.
6. **Compact cards.** A card in a grid SHALL use a smaller heading, less padding and a compact ghost guide.
7. **No coroner's notes.** Without the notes, the cause and the fix cards SHALL be absent and the layout SHALL close up without a gap.

## Stages
1. The hero, the groups, the jump buttons and compact cards. (done)
2. Folded lists with "Show all".
3. Phone: collapsed cards and a sticky summary bar.