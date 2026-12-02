# Requirements: Séance user interface

> Layout note, 2026-12-02: the order of the sections, the gauge and the single-column layout described here were replaced by `.kiro/specs/report-layout`. The content rules, data flow, errors and accessibility rules here still apply.

## Introduction

This feature adds the user interface on top of `POST /api/autopsy` (see `.kiro/specs/ai-autopsy`). It has two pages, as `product.md` requires: a home page with one input, and a report page that shows the autopsy as a "Death Certificate". All user-facing text follows `.kiro/steering/voice.md`.

## Glossary

- **Home page**: `/`. It holds the case-file input card, a paper sheet with a cyan document tab.
- **Report page**: `/report/{owner}/{repo}`. The URL holds the repo, so it is also the share link.
- **Report**: the `{ vitals, autopsy }` object returned by `POST /api/autopsy`.
- **Ghost guide**: a small ghost character that shows one line per section.
- **Reduced motion**: the user's `prefers-reduced-motion: reduce` setting.
- **UI error code**: an API `ErrorCode`, or `OFFLINE` when the browser could not reach Séance.

## Requirement 1: Home page

**User story:** As a developer, I want to paste a repo URL and summon its report, so that I can start without reading instructions.

### Acceptance criteria

1. THE home page SHALL show a case-file card with one labeled URL field and a "Summon" button.
2. THE home page SHALL show 3 "Try a famous grave" buttons that fill the URL field with `atom/atom`, `ariya/phantomjs`, and `douglascrockford/JSON-js`. The first two are archived (dead); the third is complete. (`palantir/tslint` was replaced by status-and-hardening Requirement 1.5.)
3. WHEN the user submits THE home page SHALL validate the field with `parseRepoUrl`, the same parser the server uses.
4. IF validation fails THEN THE home page SHALL show an inline error below the field with the same coroner message the server would send, SHALL mark the field `aria-invalid`, and SHALL NOT navigate.
5. WHEN validation succeeds THE home page SHALL navigate to `/report/{owner}/{repo}`.
6. WHEN the user types or picks an example THE home page SHALL clear the inline error.
7. WHEN the user picks an example THE home page SHALL move focus to the URL field.

## Requirement 2: Loading state

1. WHILE a report is loading THE report page SHALL show the ghost and a coroner-voice message, and SHALL rotate through at least 4 messages every 3.5 seconds. The first message is "Summoning the spirit...".
2. WHERE reduced motion is on THE report page SHALL show only the first message, with no animation.
3. WHILE loading THE report page SHALL expose one polite live region with fixed text, so screen readers hear one announcement instead of every rotating message. THE rotating text itself SHALL be hidden from assistive technology.

## Requirement 3: Report sections

**User story:** As a developer, I want a clear certificate, so that I can judge the project in under a minute.

### Acceptance criteria

1. THE report page SHALL show these sections in this order, each as a `section` labeled by its heading:
   1. **Header:** an `h1` with the repo name, a case-file card with a verdict stamp (rust for dead, cyan ink for alive, black ink for complete), the date, an evidence-strength badge, a confidence badge, and the status reasons. Complete and alive cards carry `data-card="calm"`. A dead report also shows a small tombstone above the title: an inline SVG with `role="img"` and a label that names the repo and the years. Complete and alive reports never show it. The tombstone holds no text, uses only theme colors at 4.5:1 or better, and animates only when the visitor has not asked for reduced motion.
   2. **Cause of death** (dead), **Why it is quiet** (complete), or **Why it is still breathing** (alive).
   3. **Vital signs.**
   4. **Status evidence** (added by signal-depth).
   5. **Timeline** of commits per year.
   6. **Revival Score**, or **Health score** for complete projects, with the score breakdown.
   7. **What it was meant to do.**
   8. **What broke it.**
   9. **Resurrection steps.**
   10. **Living forks.**
   11. **Modern alternatives.**
   12. **Evidence.**
2. THE header SHALL show the case file with `owner/repo` and the years from the creation year to the last-commit year, or "unknown" when there is no commit.
3. THE header SHALL show, for dead projects, the verified time of death as a long date (for example "June 5, 2026") with the model's reason, or "Unknown" when the date is `unknown`. Complete projects show "Resting since" and alive ones "Last pulse", both with the last human commit date from GitHub.
4. THE confidence badge SHALL show the words "Confidence: high", "Confidence: medium", or "Confidence: low", so meaning never depends on color.
5. THE cause of death SHALL reveal with a typewriter effect. WHERE reduced motion is on THE text SHALL appear at once. Screen readers SHALL get the full text immediately, not the partial text.
6. THE vital signs section SHALL list last human commit date, years since last human commit, percent of unanswered issues, archived, license, and the open backlog. WHERE a value is unknown THE section SHALL show "unknown". It SHALL NOT guess.
7. THE vital signs section SHALL state exactly what was sampled ("Based on the last 100 commits and 26 issues."), how many bot commits were ignored, and which limits were hit (status-and-hardening Requirement 2.3).
8. THE timeline SHALL be an inline SVG bar chart with one bar per year for the 5 years in `commitsPerYear`, including years with zero commits. THE chart SHALL include a text alternative.
9. THE Revival Score section SHALL show a gauge, the score as text, the label, and a "stamped" animation on the label. WHERE reduced motion is on THE label SHALL appear without animation.
10. THE forks section SHALL list the active forks as links to GitHub. WHEN there are none THE section SHALL say none were found in the sample.
11. THE modern alternatives section SHALL list verified alternatives with a GitHub link and unverified ones with an "unverified" label, with a note on how they are checked. WHEN none is verified THE section SHALL say "No verified alternatives found."
12. THE evidence section SHALL list every evidence string and link to the repository on GitHub so users can verify the claims.
13. WHEN the report appears THE report page SHALL move focus to the `h1`.

## Requirement 4: Ghost guide

1. THE report page SHALL show the ghost guide, an inline SVG, with one line at the top of each of the 12 sections.
2. THE lines SHALL come from a static list in the coroner voice. Each line SHALL be one sentence of at most 15 words.
3. THE ghost SHALL be hidden from assistive technology, and each line SHALL be preceded by visually hidden "Ghost guide says:" text.

## Requirement 5: Actions

1. WHEN the user presses "Download RESURRECT.md" THE report page SHALL generate the file with `generateResurrectMd` and download it as `RESURRECT.md`.
2. WHEN the user presses "Copy share link" THE report page SHALL copy `{origin}/report/{owner}/{repo}` to the clipboard and say so in a live region.
3. IF the clipboard is unavailable or refuses THEN THE report page SHALL say so, in a live region, and tell the user to copy the address bar link.
4. WHEN someone opens a share link THE report page SHALL fetch the report again. The server cache serves repeats within 10 minutes.

## Requirement 6: Error screens

**User story:** As a developer, I want to know what went wrong and what to do, with a bit of humor.

### Acceptance criteria

1. THE report page SHALL show an error screen for every UI error code. Required codes: `INVALID_URL`, `REPO_NOT_FOUND`, `GITHUB_RATE_LIMITED`, `RATE_LIMITED`, `AI_FAILED`, and the network cases `NETWORK_ERROR` and `OFFLINE`. The remaining codes (`UPSTREAM_ERROR`, `INVALID_REQUEST`, `INTERNAL_ERROR`) SHALL also have screens, so no code falls through.
2. EACH error screen SHALL show a funny headline, a sentence saying what happened, a sentence saying what to do next, and a "Try again" button.
3. WHEN the user presses "Try again" THE report page SHALL fetch the report again, except for `INVALID_URL`, `REPO_NOT_FOUND`, and `INVALID_REQUEST`, where retrying the same request cannot help. For those THE button SHALL go to the home page.
4. WHEN the browser cannot reach the server THE report page SHALL show the `OFFLINE` screen.
5. THE report page SHALL validate the API response with Zod. IF the response is not a valid report or a known error THEN THE report page SHALL show the `INTERNAL_ERROR` screen.
6. WHEN an error screen appears THE report page SHALL announce it as an alert and move focus to its headline.

## Requirement 7: Accessibility

1. THE UI SHALL be fully usable with the keyboard, using native buttons, links, and inputs, in reading order.
2. THE UI SHALL show a visible focus ring on every focusable element, and a "Skip to content" link SHALL be the first focusable element.
3. ALL text SHALL have a contrast ratio of at least 4.5:1 against its background.
4. THE loading state and every error SHALL be announced through a live region.
5. EACH informative SVG (the timeline and the gauge) SHALL have an accessible name. THE decorative ghost SHALL be hidden from assistive technology.
6. THE gauge SHALL render its value as real text, followed by visually hidden "out of 100", so screen readers read it once. THE gauge SVG SHALL have the accessible name "Revival Score gauge".
7. THE timeline SHALL include a visually hidden table with the same data.
8. THE UI SHALL pass the automated axe-core checks that work without a layout engine.

## Requirement 8: Responsive layout

1. THE UI SHALL work from 360px wide to desktop, with no horizontal scrolling at 360px.
2. Long values (repo names, URLs, evidence strings) SHALL wrap instead of overflowing.
3. Touch targets SHALL be at least 44px high.

## Requirement 9: Visual style

1. THE UI SHALL look like a haunted forensic case file: a warm parchment graph-paper background, black typewriter headings with clean sans-serif body text, terracotta-rust action buttons, cyan document tabs, and a yellow highlighter for key words. The light theme SHALL use no purple and no glowing neon. It SHALL use Tailwind CSS only, with no UI, chart, or animation libraries.
2. THE UI SHALL offer a dark Halloween theme next to the light one. The dark theme SHALL use near-black violet paper, cream ink, violet document tabs and highlighter, and pumpkin-orange actions, and SHALL add decorations: jack-o-lanterns and pumpkins, bats, a moon, and cobwebs. The light theme SHALL stay as designed.
3. THE UI SHALL show a labeled "Dark mode" switch on both pages, reachable by keyboard right after the skip link. The first visit SHALL follow the system color-scheme setting, and a saved choice SHALL win after that. The choice SHALL be saved only in the visitor's own browser. IF the browser refuses to save it THEN the UI SHALL still switch and SHALL say that the choice lasts for this visit only and what to do.
4. THE theme SHALL be set before the first paint, so a dark visitor never sees a light flash.
5. THE decorations SHALL be hidden from assistive technology, hold no text, take no clicks, never cover content, and show only in dark mode. THE dark palette SHALL meet the same contrast ratios as the light one, checked by palette.test.ts.
6. THE UI SHALL use no web fonts.
7. WHERE reduced motion is on THE UI SHALL turn off all CSS animations and transitions, including the flickering pumpkin faces and drifting bats.

## Requirement 10: Report links

1. THE core engine SHALL add `activeForks` (name, GitHub URL, last push date, at most 5) to VitalSigns, built only from fork names that match GitHub's name rules.
2. THE AI prompt SHALL NOT include `activeForks`. The model only gets what the AI spec lists.

## Requirement 11: Report navigation and visual hierarchy

**User story:** As a developer reading a long report, I want a clear way back and stronger visual hierarchy, so that I never feel trapped in the graveyard.

### Acceptance criteria

1. THE report route SHALL show a visible navigation bar above loading, error, and successful states, with a native link labeled "Back to Séance" that always goes to `/` and a truncated `owner/repo` label identifying the current report.
2. WHEN a terminal error sends the user home THE client SHALL replace the report history entry with `/`, so browser Back does not immediately reopen the same terminal error.
3. THE navigation bar SHALL stay visible while scrolling, SHALL have a touch target of at least 44px, and SHALL have the accessible name "Report navigation".
4. ON mobile, the report action buttons SHALL fill the available width and stack. ON wider screens they SHALL use their natural width in a row.
5. THE cause, score, and next-steps sections SHALL have stronger visual emphasis than supporting evidence sections, without changing their content or order.
6. THE report SHALL keep long repository names and links inside the viewport, and the body background SHALL scroll normally on small screens instead of using a fixed attachment.
7. THE home page SHALL explain in one short paragraph what Séance does, show the fixed facts "Evidence first", "No login", and "Public repositories", and label the repository form as a case to open.
