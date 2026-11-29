# Tasks: Séance user interface

- [x] 1. Core engine: add `activeForks` to VitalSigns, tighten `url`, keep forks out of the AI prompt. _Requirements: 10_
- [x] 2. Tooling: jsdom, Testing Library, user-event, axe-core. Two Vitest projects (node and jsdom).
- [x] 3. Theme, layout, skip link, focus ring, reduced-motion safety net. _Requirements: 7, 9_
- [x] 4. Copy and helpers in `src/lib`: `copy`, `format`, `shareLink`, `examples`, `report`. _Requirements: 4, 6_
- [x] 5. Home page: `HomeForm`, `HomeScreen`, `CaseFile` (was `Tombstone`). _Requirements: 1_
  - [x] 5.1 Component tests for validation, examples, keyboard order, and axe.
- [x] 6. `LoadingScreen` and `useReducedMotion`. _Requirements: 2_
- [x] 7. `ErrorScreen` for every code, plus tests. _Requirements: 6_
- [x] 8. `fetchReport` with Zod validation and status mapping. _Requirements: 6.4, 6.5_
- [x] 9. Report sections. _Requirements: 3, 4_
  - [x] 9.1 `Gauge`, with the 0-100 property test.
  - [x] 9.2 `TimelineChart` and `Typewriter`.
  - [x] 9.3 `VitalSignsList`, `Section`, `GhostGuide`, `DeathCertificate`.
- [x] 10. Share and download buttons. _Requirements: 5_
- [x] 11. `ReportView`, `ReportScreen`, and the `/report/[owner]/[repo]` route.
- [x] 12. Palette contrast test. _Requirements: 7.3_
- [x] 13. Verify: `tsc --noEmit`, `vitest run`, `next build`, and a headless-browser check at 360px.
