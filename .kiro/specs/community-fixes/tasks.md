# Tasks: Community fixes waiting

- [x] 1. Schemas and pure logic. _Requirements 2, 3, 4, 6_ `src/lib/communityFixes.ts`, schemas, `communityFixes.test.ts` and `communityFixes.property.test.ts` (P1-P8, plus P5 at the cap).
- [x] 2. GitHub requests. _Requirement 1_ `fetchCommunity` in `github.ts`, fake kinds in `test/fakeGitHub.ts`, `github.community.test.ts` (success, 404, 422, 403, 429, malformed body, network error, call cap).
- [x] 3. Service, route and limiter. _Requirement 5.1-5.4_ `communityService.ts`, `engine.ts`, `instances.ts`, `api/report/community/route.ts`, `communityService.test.ts`, `engine.limiters.test.ts`.
- [x] 4. UI. _Requirement 5.5-5.6_ `reportParts.ts`, `CommunityFixes.tsx`, copy, mounting in `DeathCertificate`/`ReportView`, `CommunityFixes.test.tsx` with axe. Section-count tests updated with "was / now" comments (12 to 13 sections).
- [x] 5. Verification.
  - [x] Deliberate-bug checks 1-4: all four caught (bot check by P3, docs-as-meaningful by P2, swapped rules by P7, failed compare as finding by P8).
  - [x] `security-reviewer` run: PASS WITH NOTES (3 medium, 2 low). Fixed: partial sections are no longer cached (`complete` flag), a compare with no file list is "not checked", the section limit is 20 a minute, request bodies are capped at 32 KB before parsing (`routeHandler.bodyCap.test.ts`). Not fixed: the first `x-forwarded-for` entry is client-controlled unless a trusted proxy overwrites it. This predates the feature and affects every route, so it is left for the final hardening step.
  - [x] `test-reviewer` run: found doc-stem false positives (`lib/history.js` counted as docs), a presentation of missing data as "none found", and untested ordering, truncation and message limits. Fixed and tested. Still open: timeout, 403 and 429 cases for the file-list request, and a cross-origin redirect case for compares.
  - [x] Resolved after review: nothing found with part of the sample unanswered now gives the "unknown" recommendation, not "none".
  - [x] `tsc`: no errors. `next build`: succeeds, `/api/report/community` listed.

## Deviations from the design

- Static route `api/report/community` instead of `api/report/[part]`: simpler, no param validation. A second part can add its own folder.
- `partsLimiter` is 20 a minute, not 40 as first written, after the security review (one uncached request can cost about 20 GitHub calls).
- The report gained a `complete` flag and an `unknown` recommendation, which the first design did not have.
