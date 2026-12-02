# Design: Séance user interface

> Layout note, 2026-12-02: the order of the sections, the gauge and the single-column layout described here were replaced by `.kiro/specs/report-layout`. The content rules, data flow, errors and accessibility rules here still apply.

## Routes

| Route | File | Notes |
| --- | --- | --- |
| `/` | `src/app/page.tsx` | Renders `HomeScreen`. |
| `/report/[owner]/[repo]` | `src/app/report/[owner]/[repo]/page.tsx` | Server component. Reads the params and renders `ReportScreen`. The path is the share link. |

The report page is rendered on demand. Its content comes from the browser calling `POST /api/autopsy`, because the loading screen and the error screens need client-side state.

## Components (`src/components`)

| File | Role |
| --- | --- |
| `HomeScreen`, `ReportScreen` | Thin client wrappers. They hold `useRouter` and nothing else, so everything below can be tested without Next. |
| `HomeForm` | URL field, Summon, example graves. Takes `onSummon(ref)`. |
| `ReportView` | Validates the path with `parseRepoUrl`, then loads the report and picks the loading, error, or certificate view. Takes `onHome`. |
| `reportApi` | `fetchReport(url)`. Calls the API, validates the answer with Zod, and returns `Result<Report, UiErrorCode>`. It never throws. |
| `LoadingScreen`, `ErrorScreen` | The two non-report states. |
| `DeathCertificate` | The 11 sections in order. |
| `Section`, `GhostGuide`, `CaseFile`, `Tombstone` (dead reports only), `Halloween` (dark-mode objects), `ThemeToggle` | Layout pieces. |
| `Gauge`, `TimelineChart`, `Typewriter`, `VitalSignsList` | Section content. |
| `ReportActions`, `downloadFile` | Share and download buttons. |
| `useReducedMotion` | `useSyncExternalStore` on `(prefers-reduced-motion: reduce)`. False on the server and where `matchMedia` is missing. |

Pure text and helpers live in `src/lib`: `copy.ts` (every user-facing string in the coroner voice), `format.ts` (dates and percents), `shareLink.ts`, `examples.ts`, and `report.ts` (the response schemas).

## Data flow

```
Summon -> parseRepoUrl -> router.push(/report/o/r)
ReportView: parseRepoUrl again (bad path -> INVALID_URL screen, no request)
  -> fetchReport -> POST /api/autopsy
       network failure            -> OFFLINE
       200 + valid {vitals,autopsy} -> DeathCertificate
       200 but invalid shape      -> INTERNAL_ERROR
       error body with known code -> that code
       anything else              -> INTERNAL_ERROR (429 -> RATE_LIMITED)
```

The browser validates the response with the same Zod schemas as the server. That also guarantees every link in the report starts with `https://github.com/`.

## Error screens

`ERROR_COPY` is a `Record<UiErrorCode, ...>`, so TypeScript fails the build if an error code has no screen. Each entry holds a headline, what happened, a next step, and a retry mode. Retry modes:

- `refetch` asks the API again.
- `home` goes back to the input. It is used for `INVALID_URL`, `REPO_NOT_FOUND`, and `INVALID_REQUEST`, because the same request would fail the same way.

The button says "Try again" in both modes.

## Accessibility decisions

- **Landmarks and skip link:** the layout has one `main` and a "Skip to content" link as the first tab stop.
- **Focus rings:** one global `:focus-visible` rule, a 3px ink outline with a 3px offset and a marker-yellow ring.
- **Live regions:** the loading screen has a fixed announcement that is filled in after mount, so the region changes and screen readers speak it. The rotating text is `aria-hidden`. Error screens use `role="alert"`. Copy and download status use `role="status"`.
- **Focus management:** when the certificate or an error replaces the loading screen, focus moves to its `h1`.
- **SVGs:** the gauge and timeline are `role="img"` with names. The timeline also has a visually hidden table. The ghost is decorative (`aria-hidden`), and a visually hidden "Ghost guide says:" comes before each line.
- **Typewriter:** screen readers get the full text in an `sr-only` span. The partial text is `aria-hidden`.
- **Not by color alone:** confidence reads "Confidence: high", and inline errors start with a ✕.
- **Touch targets:** buttons are at least 44px high. The input is 48px.

## Motion

- Tailwind `motion-safe:` on every animation (stamp, gauge fill, ghost float, caret).
- A global `@media (prefers-reduced-motion: reduce)` rule turns off all animations and transitions as a safety net.
- JS timers (loading rotation, typewriter) read `useReducedMotion` and do not start when it is on.

## Styling

Tailwind v4 theme tokens in `globals.css`: `paper`, `paper-light`, `paper-deep` (parchment surfaces), `ink` and `ink-soft` (text), `line` and `line-strong` (borders), `rust` and `rust-dark` (actions; `rust-dark` for small text), `tab` and `tab-ink` (cyan document tabs), and `marker` (the yellow highlighter). System fonts only (American Typewriter or Courier for headings, system sans-serif for reading). No UI, chart, or animation libraries.

`palette.test.ts` reads these tokens from the stylesheet and checks the contrast ratios, so the numbers cannot drift from what ships.

### Dark mode (Halloween night)

The same token names get new values under `html[data-theme="dark"]` in `globals.css`, so no component needs to know which mode is on. Near-black violet paper, cream ink, violet tabs and highlighter, and pumpkin orange for actions. `rust-dark` is the small-text color, so it is the lighter orange in dark mode. Five tokens (`pumpkin`, `pumpkin-deep`, `violet`, `moon`, `stem`) color the decorations and do not change between modes. `palette.test.ts` runs every contrast rule in both modes.

- **Choosing the theme:** `src/lib/theme.ts` holds the pure rules: a saved choice wins, otherwise the system setting decides, and any other stored text counts as no choice. `THEME_INIT_SCRIPT` runs in the page head before the first paint and sets `data-theme` on `<html>`, so there is no light flash. `theme.test.ts` runs that exact script against the same cases as `resolveTheme`.
- **The switch:** `ThemeToggle` is a `role="switch"` button after the skip link. It reads `data-theme` through `useSyncExternalStore`, saves to `localStorage` in the visitor's own browser, and says so when the browser refuses. No server, account, or database is involved.
- **Decorations:** `Halloween.tsx` draws pumpkins, bats, a moon, and cobwebs as plain SVG using theme colors. Every one is `aria-hidden`, wordless, and unfocusable. A fixed scenery layer sits under the content (`z-0` under `z-10`) and ignores the pointer. The moon and corner pumpkins appear only at `xl` width, where the side margins are empty. `PumpkinPatch` is an in-flow row on the home hero and the report foot. The `dark:` variant follows the data-theme switch, not the system setting.

## Core engine and AI changes

- VitalSigns gains `activeForks` (`fullName`, `url`, `pushedAt`, at most 5) for the forks section. Fork names are checked at the GitHub boundary with `^[\w.-]{1,100}/[\w.-]{1,100}$` and a dot-segment check, and the URL is built from them.
- `vitalSignsSchema.url` now requires `https://github.com/{owner}/{repo}`.
- `activeForks` is not sent to the AI. Fork names come from strangers, and the model only gets what the AI spec lists.

## Testing

- **Jsdom project** (`*.test.tsx`): home validation, error screens, gauge (including the 0-100 property), loading rotation, typewriter, timeline, certificate (order, unknown values, links), actions, and the report loading flow. Most of them also run axe-core.
- **Node project** (`*.test.ts`): `fetchReport` status mapping, ghost line limits, error copy coverage, formatting, share link round trip, and palette contrast.
- Vitest uses two projects so pure code runs without a DOM.
- **Checked by hand in headless Edge:** layout at a true 360px width (no horizontal overflow on the home page, the report with a very long repo name, the error screens, or the loading screen) and the real `/report/atom/atom` flow. Contrast on rendered pixels is covered by the palette test, not a browser run.

## Changes from status-and-hardening

- `DeathCertificate` reads `vitals.status`. `STATUS_COPY` in `src/lib/copy.ts` holds the per-status certificate name, badge, date label, and section titles, and `GHOST_LINES_BY_STATUS` overrides some ghost lines. Section ids and order do not change.
- New components: `ScoreBreakdown` (points out of max, with the explainer) and `ReportNotices` (saved example, rename, fork, moved, in one `role=""note""` box). Notice links go to `/report/{owner}/{repo}`, the only links that do not start with `https://github.com/`.
- `Gauge` takes a `title`, so its accessible name is ""Health score gauge"" for complete projects.
- `VitalSignsList` uses the `Real` commit fields and the sample notes from `sampleNotes`.
- `ERROR_COPY` has `DAILY_LIMIT` (retry mode `home`, where the example graves still work).
- The example graves are `atom/atom`, `ariya/phantomjs`, and `douglascrockford/JSON-js`.

## Changes from signal-depth

- **New section** `signals`, titled "Status evidence", after "Vital signs": `StatusEvidence` lists every signal with its value and its direction in words ("Sign of life", "Sign of decay", "Neutral"), never by color alone, plus the evidence note. The header shows an "Evidence: high | medium | low" badge next to the confidence badge.
- **Vital signs** gain six rows: last release, last merged pull request, people committing in the last year, commit trend, closed issues, and CI. Null values say "unknown", unavailable ones "unknown (GitHub did not answer)", and known absences "None published" or "None among recently closed".
- **Score** shows seven parts, the source of the Activity part, and a "What this cannot see" note.
- **Report without the coroner's notes** (`aiAvailable: false`): a notice "The coroner's notes are unavailable." with the reason's copy from `AI_REASON_COPY`. The cause, purpose, what broke it, steps, alternatives, and evidence sections are hidden, and the confidence badge is gone. The RESURRECT.md button is shown disabled with a reason and a next step. A dead report shows the last GitHub activity date as its date. The repository link moves into the status evidence section.
- **Errors:** `fetchReport` returns `{ code, aiReason? }`. `ErrorScreen` uses `AI_REASON_COPY` for AI_FAILED with a reason; KEY_MISSING and BILLING send "Try again" home.

## Navigation and visual polish

Added after signal-depth:

- `ReportScreen` is the route shell. A sticky `<nav aria-label="Report navigation">` appears before `ReportView`, so "Back to Séance" is present during loading, errors, and a successful report. It is a normal `Link href="/"`, which is deterministic for direct links and works before hydration. Terminal-error navigation still uses `onHome`, now with `router.replace("/")` to avoid a report/home/report history loop.
- The route bar shows the current `owner/repo` with truncation and a decorative ghost. The link target is 44px high and remains keyboard-visible through the global focus ring.
- The root content width is `max-w-4xl` (was `max-w-3xl`), while the home form and report header keep their own narrower maximums. This gives two-column evidence and vital-sign grids room without making prose too wide.
- `Section` gives cause, score, and next steps a green accent, gradient, and tomb shadow. Supporting sections use a quieter translucent surface. Section spacing increases from 1.5rem to 2rem on mobile and 2.5rem on wider screens.
- Report actions stack and fill the width on mobile, then return to natural-width controls at `sm`. The header case file uses less top padding on mobile, and ghost guides use a smaller icon and tighter bubble.
- Long report links use `overflow-wrap:anywhere` rather than `break-all`, preserving ordinary words while still containing raw URLs and long repository names.
- The home hero now says what the product does, shows three fixed facts, and gives the form a clear "Open a case" heading. The two-page product scope is unchanged.
- `globals.css` adds a second subtle radial light. `background-attachment: fixed` applies only from 640px upward, avoiding mobile Safari's fixed-background stutter.
- Tests: `ReportScreen.test.tsx` covers the persistent home link, repository label, terminal-error replace, and axe. Existing home, certificate, action, palette, and accessibility tests cover the class-only polish without brittle full-class assertions.
