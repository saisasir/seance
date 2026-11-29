# Design: Séance user interface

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
| `Section`, `GhostGuide`, `Tombstone` | Layout pieces. |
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
- **Focus rings:** one global `:focus-visible` rule, a 3px green outline with a 3px offset.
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

Tailwind v4 theme tokens in `globals.css`: `crypt-950/900/800/700` (dark purple), `bone` and `bone-dim` (text), and `glow` (the one green accent). System fonts only (Georgia-style serif for headings, monospace for the typed text). No UI, chart, or animation libraries.

`palette.test.ts` reads these tokens from the stylesheet and checks the contrast ratios, so the numbers cannot drift from what ships.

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