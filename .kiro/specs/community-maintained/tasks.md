# Tasks: Community-maintained fork
- [x] 1. Schema and pure logic. _Requirements 1, 2, 4_ `schemas.ts` (`behind_by`), `communityFixes.ts` (`pickMaintainedForks`, `maintainedForks`), `communityMaintained.test.ts`, `communityMaintained.property.test.ts` (P1-P8).
- [x] 2. UI. _Requirement 3_ `CommunityFixes.tsx` (block `MaintainedForks`), `copy.ts`, `CommunityFixes.maintained.test.tsx` with axe. `CommunityFixes.card.test.tsx` updated: the opened card now has a third heading (was two).
- [x] 3. Verification.
  - [x] Deliberate-bug checks, one at a time, each restored afterwards:
    1. Dropped the `source` requirement: caught by the tests-only, docs-only and CI-only case (and P1).
    2. `behind_by ?? 0` instead of null: caught by the unknown-behind test (and P2).
    3. Push-date comparison reversed: caught by the window test (4 failures).
    4. Cap raised to 4: caught by the cap test (and P5).
    5. Minimum human commits lowered to 1: caught by the minimum-commits and bot-commit tests (2 failures).
    6. "successor" added to the sentence: caught by the wording test (and P8).
  - [x] Existing community, evidence and plan tests pass. No evidence ID or recommendation rule changed.
## Deviations from the design
- The block is always shown in the Community card, also when the card is closed, so the plain "none found" sentence is never hidden behind "Show more".
- No new evidence kind: a maintained fork reuses its `FORK-` ID, so the evidence catalogue and its tests are untouched.
