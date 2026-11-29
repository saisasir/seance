# Tasks: README signal precision

- [x] 1. Write the new tests first and watch them fail. _Requirements 1-5_
  - [x] 1.1 `src/lib/readmeSignal.precision.test.ts`: goji README, phrase tables, negation, strong phrases, `readmeMovedTo`, P1, P4, P5.
  - [x] 1.2 `src/lib/status.precision.test.ts`: moved with recent and stale commits, archived and deprecated, P2, P3.
  - [x] 1.3 `src/lib/vitals.readmePrecision.test.ts`: goji and a moved-but-active repository through `computeVitalSigns`.
  - [x] 1.4 One component test for an alive report with `movedTo`.
  - [x] 1.5 Run them on the current code and record why they fail. Result: 47 of 104 failed, all for the expected reasons (goji returned `moved`, a recent commit gave `dead`, a suppressed phrase still supplied a link, the notice used the old wording). The 57 that passed were the preservation cases.
- [x] 2. Implement `src/lib/readmeSignal.ts`. _Requirements 1-3_ One test then failed ("It is not\nstill maintained."), which showed the sentence rule must not split on single line breaks. Fixed in the source and in the docs.
- [x] 3. Implement the `moved` rule in `src/lib/status.ts` and the notice wording in `ReportNotices.tsx`. _Requirements 4-6.1_
- [x] 4. Update the old tests that encode the old behavior (`status.test.ts`, `vitals.hardening.test.ts`). Weaken or delete nothing. _Requirement 6.3_ Inputs and the P1 exception list changed. Every assertion stayed.
- [x] 5. Update the status-and-hardening docs. _Requirement 6.2_
- [x] 6. Check the properties by breaking the code on purpose, then restore it. Five deliberate bugs, all caught.
- [x] 7. Verify: `tsc`, `vitest`, `next build`, and `npm run benchmark -- zenazn/goji`. Result: no type errors, 780 of 780 tests pass (692 before), the build succeeds, and goji is complete (65, "Complete, resting peacefully") instead of dead.
