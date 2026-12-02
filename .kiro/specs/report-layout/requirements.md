# Requirements: Report layout

Status: built and in use (Plans E and G, 2026-12-02). Each requirement below says what it is now. Where it changed, a "Was" note says what it was.

## Problem
The report was one long column of about 9,000px. Most readers stop scrolling early, so the best parts (community fixes, the ecosystem record, the recovery plan) went unseen. The layout must show the verdict on the first screen and the whole report in a few screens, without hiding any fact.

## Rules that do not change
- Every "unknown", every incomplete-data note and every ghost guide line stays in the page. A card never hides that something is missing. A short version may keep a note out of sight until the card opens, but the note stays in the page for assistive technology.
- The ghost guide speaks one sentence of at most 15 words per section.
- Two pages only. No new request, no new data, no new package. This is a change of layout.
- Both color modes keep their theme: parchment and graph paper in light mode, the Halloween night in dark mode. The card order is the same in both.
- Headings stay in a logical order. Everything is reachable by keyboard, and no information is shown by color alone.

## Requirements
1. **Verdict first.** The top of the report SHALL show, together: the case file (name, years, status stamp, ghost guide), three tiles (Revival Score, cause of death when there are coroner's notes, time of death with its evidence and confidence), and the reasons for the status.
2. **Cards in groups.** The remaining sections SHALL sit in labelled groups of cards: Health (status evidence, commits per year, vital signs), The fix (what it was meant to do, what broke it, resurrection steps), People & packages (living forks, ecosystem record, recovery plan, then the wide community card), Tools (the timeline of dated facts and, for a dead project, the simulator) and More (alternatives, evidence). The order SHALL be the same in light and dark mode. _Was: the recovery plan was a full-width card after the tools._
3. **Screen sizes.** A group SHALL show three cards in a row at 1280px and wider and two in a row below that, on a phone too. The cards in a row SHALL be the same height. _Was: one card per row on a phone._
4. **Short versions.** A card SHALL show a short version of its content and a highlighted control that opens the whole card. The control SHALL say how many things it holds back when it can ("Show more (9)"). Opening a card SHALL make it take the whole row, on every screen size, and the same control ("Show less") SHALL close it. _Was: native "Show all (N)" folds, and on a phone cards folded into bars._
5. **One open at a time.** Only one card SHALL be open at a time. Opening a card SHALL close the one that was open. This includes the three hero tiles ("See the 7 parts" on the score tile).
6. **Nothing removed.** A short version SHALL keep what it holds back in the page, so a screen reader still reads it. Cards whose content cannot choose a short version SHALL be cut at a height, and the cut-off part SHALL be `inert`, so a keyboard never lands on a link nobody can see.
7. **One bar.** The page SHALL keep one bar on screen while it scrolls. It SHALL hold the way back, the repository name, the status, the score and the date, and the jump buttons. The jump button for the part of the page being read SHALL be selected, and a tap SHALL select it at once. A link SHALL point to an element that exists. A group that does not exist (the fix without coroner's notes, the simulator for a project that is not dead) SHALL have no link. _Was: a thin summary bar that appeared after the verdict scrolled away, and a separate row of jump buttons._
8. **Community.** The community card SHALL show the recommendation, and when it opens, the unmerged pull requests and the forks as cards in rows (three to a row on a wide screen, two on a phone).
9. **No coroner's notes.** Without the notes, the cause and the fix cards SHALL be absent and the layout SHALL close up without a gap.
10. **Looks.** Light mode SHALL use black frames with a hard shadow, square pastel icon badges and yellow ghost chips. Dark mode SHALL use a thin violet frame, flat dark cards, round badges, a dotted line under each heading, and orange only for actions, stamps and the selected button. The theme switch SHALL stay on screen at the bottom right.

## Stages
1. Hero, groups, jump buttons, compact cards (Plan E). Done.
2. Folded lists with "Show all". Done, replaced in stage 5.
3. Phone: collapsed cards and a thin summary bar. Done, replaced in stage 5.
4. The F4 look: one sticky bar, framed cards, dark and light themes (Plan G). Done.
5. Short versions, "Show more (n)", one open at a time, two cards per row on a phone, equal-height rows, community as cards. Done.
