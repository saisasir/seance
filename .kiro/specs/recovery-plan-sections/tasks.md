# Tasks: Recovery plan sections

- [x] 1. `planDecision.ts` (allowed verdicts), tests with P6. _Requirement 4.1_
- [x] 2. Evidence: `RECOMMENDATION` entry, `Catalogue.recommendation` and `allowedVerdicts`. _Requirement 3_
- [x] 3. Schemas and checks in `recoveryPlan.ts`, tests first with P1-P5, P8. _Requirements 1, 2, 4_
- [x] 4. Prompt. _Requirement 5_
- [x] 5. Service: `PLAN_MAX_TOKENS`, timeout per request in both AI clients, `capped`. _Requirements 1.6, 6_
- [x] 6. Exports (`planExport.ts`) with P7. _Requirement 8_
- [x] 7. UI (`RecoveryPlan.tsx`, `copy.ts`), axe check. _Requirement 7_
- [x] 8. Verification: deliberate-bug checks, full `npx vitest run`, `npm run typecheck`.

## Deliberate-bug checks

(filled in during task 8)

Bug checks run 2026-12-02: verdict allowed regardless of status (caught), unknown evidence IDs kept (caught), section item cap removed (caught). Full run and typecheck pass.
