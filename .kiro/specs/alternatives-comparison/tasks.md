# Tasks: Living alternatives comparison
- [x] 1. Schemas and pure logic. _Requirements 3, 4_ `schemas.ts` (`gitHubAlternativeRepoSchema`, `gitHubAlternativeReleaseSchema`), `alternativesCompare.ts`, `alternativesCompare.test.ts`, `alternativesCompare.property.test.ts` (P1-P10).
- [x] 2. GitHub client. _Requirement 2_ `fetchAlternative` in `github.ts`, `github.alternative.test.ts`: success, 404 release, failed repository, failed release, call cap, encoding of the path.
- [x] 3. Service, route, wiring. _Requirement 1_ `alternativesService.ts`, `engine.ts`, `instances.ts`, `api/report/alternatives/route.ts`, `alternativesService.test.ts`, `route.test.ts`.
- [x] 4. UI. _Requirement 5_ `AlternativesCompare.tsx`, `reportParts.ts`, `DeathCertificate.tsx` (mounted in the Modern alternatives card, shown when the card opens), `copy.ts` (`ALTERNATIVES_COPY`), `AlternativesCompare.test.tsx` with axe.
- [x] 5. Verification.
  - [x] Deliberate-bug checks, one at a time, each restored afterwards:
    1. Archived alternative keeps the "pushed recently" rule: caught (unit test and P4).
    2. A failed release request read as "no release": caught (4 failures).
    3. Unknown push date read as "similar" activity: caught (unit test and P2).
    4. Equal star counts fire the "more stars" rule (`>=`): caught by a new unit test for equal stars, and by P3.
    5. A partial answer is cached (the cache rule changed): caught by the service tests (2 failures).
    6. A third GitHub request per alternative: caught by the client tests (exactly-two-requests and the cap test).
    7. A rule sentence that does not come from GitHub: caught by the wording check.
    8. The "archived" rule removed from the not-suit list: caught.
  - [x] `npx vitest run` and `npm run typecheck`: see the final report.
## Deviations from the design
- Loaded with a button, not on page load, so a report costs no extra GitHub requests unless the reader asks. The state is kept when the card closes.
- Commits per year are not collected, because they need a third request (cut, and the UI says so).
- The original's activity is compared by last push, because that is the one date GitHub gives for an alternative in one call.
- Both licences missing is "unknown", not "same": nothing is shared.
- The "not ready" answer is a 200 with `{ state: "not-ready" }`, not an error code, so the UI shows a plain message without a retry loop.
