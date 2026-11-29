# Tasks: Deprecated signal precision

- [x] 1. Write the new tests first and watch them fail. _Requirements 1-5_
  - [x] 1.1 `test/claudeCodeReadme.ts`: the start of the real claude-code README, fetched on 2026-11-29.
  - [x] 1.2 `src/lib/readmeSignal.deprecated.test.ts`: claude-code README, whole-project and part-only phrase tables, negation, ranking, P3.
  - [x] 1.3 `src/lib/status.deprecated.test.ts`: deprecated with recent and stale commits, archived, P1, P2, P4.
  - [x] 1.4 `src/lib/vitals.deprecated.test.ts`: claude-code through `computeVitalSigns` is alive.
  - [x] 1.5 `src/lib/autopsyChecks.alive.test.ts`: backed and unbacked lists, the code-built list, P5.
  - [x] 1.6 Alive status note in `autopsyPrompt.test.ts`, alive header in `DeathCertificate.status.test.tsx`.
  - [x] 1.7 Run them on the current code. Result: 41 failed, all for the expected reasons. The component test passed, because the header already used the last human commit for alive.
- [x] 2. Narrow the deprecated phrases in `src/lib/readmeSignal.ts`. _Requirements 1-2_
- [x] 3. Add the quiet guard and the alive reason in `src/lib/status.ts`. _Requirement 3_
- [x] 4. `applyStatusRules(autopsy, vitals)`, `isBackedItem`, `aliveProblems` in `src/lib/autopsyChecks.ts`; pass VitalSigns from `autopsyService.ts`. _Requirement 5_
- [x] 5. Alive rules in `src/lib/autopsyPrompt.ts`. _Requirement 4.1_
- [x] 6. Update the old tests that encode the old behavior. Weaken or delete nothing. _Requirement 6.2_
- [x] 7. Update the status-and-hardening and readme-signal-precision docs. _Requirement 6.1_
- [x] 8. Check the properties by breaking the code on purpose, then restore it. Five deliberate bugs, all caught.
- [x] 9. Verify: `tsc`, `vitest`, `next build`, and a live check. Result: no type errors, 873 of 873 tests pass (799 before), and anthropics/claude-code is `alive` on live GitHub data (last human commit today, signal `none`, score 59). The full benchmark has 0 errors and 3 of 3 labeled repositories correct (atom/atom, ariya/phantomjs, palantir/tslint, all archived). The other 12 are still "TODO" in `repos.json`. Their statuses match the groups they were picked for (5 alive, 5 complete, 2 dead), and zenazn/goji is still complete.
