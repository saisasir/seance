# Tasks: Signal depth

- [x] 1. Three fail-soft GitHub requests. _Requirements 1.1_ Schemas, `optional()`, CI after the repository answers, fakes (`releases`, `mergedPulls`, `actions` kinds) and fixtures. `github.optional.test.ts`, including P7. Updated: `github.test.ts` (nine endpoints), `github.hardening.test.ts` (9 redirected calls).
- [x] 2. Derived signals in VitalSigns and the vital signs list. _Requirements 1.2-1.4, 6.3_ `vitals.signalDepth.test.ts`, including P8.
- [x] 3. Evidence-first `classifyStatus` and `statusEvidence`. _Requirements 2.1-2.5, 2.7_ `status.signalDepth.test.ts`, including P1-P4. Shared fixture `test/statusSignals.ts`. Rewrote the old status tests with "was / now" comments.
- [x] 4. Evidence strength, its note, and the certificate list and badge. _Requirements 2.6, 6.2_ P9. The rule was adjusted after the live benchmark (resolved conflict 4).
- [x] 5. Seven-part score and "What this cannot see". _Group 3, Requirement 6.1_ P5, P6. Rewrote `score.test.ts` and `score.property.test.ts`.
- [x] 6. README phrase patch. _Group 4_ P10.
- [x] 7. Typed AI failure reasons, the billing flag, and per-reason copy. _Requirements 5.1-5.2_ `aiFailure.test.ts`, including P11.
- [x] 8. Report without the coroner's notes. _Requirement 5.3_ Service, report schema, saved examples, sample generator, UI (hidden sections, disabled download, notice).
- [x] 9. Prompt uses the evidence; new numbers back alive problems; release and merge dates are allowed death dates.
- [x] 10. Benchmark columns, spec docs, deliberate-bug checks, and verification.
  - [x] Deliberate-bug checks for P2, P3, P4, P5. P5 was not caught at first; the test was strengthened, and then it was.
  - [x] `tsc`: no errors. `vitest`: 1,024 of 1,024 tests pass (873 before). `next build`: succeeds.
  - [x] Live benchmark with GITHUB_TOKEN: 0 errors, 3 of 3 labeled repositories correct (atom/atom, ariya/phantomjs, palantir/tslint). The 12 TODO repositories match the groups they were picked for (5 alive, 5 complete, 2 dead).
