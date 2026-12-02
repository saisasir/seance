# Tasks: Recovery plan sections

- [ ] 1. `planDecision.ts` (allowed verdicts), tests with P6. _Requirement 4.1_
- [ ] 2. Evidence: `RECOMMENDATION` entry, `Catalogue.recommendation` and `allowedVerdicts`. _Requirement 3_
- [ ] 3. Schemas and checks in `recoveryPlan.ts`, tests first with P1-P5, P8. _Requirements 1, 2, 4_
- [ ] 4. Prompt. _Requirement 5_
- [ ] 5. Service: `PLAN_MAX_TOKENS`, timeout per request in both AI clients, `capped`. _Requirements 1.6, 6_
- [ ] 6. Exports (`planExport.ts`) with P7. _Requirement 8_
- [ ] 7. UI (`RecoveryPlan.tsx`, `copy.ts`), axe check. _Requirement 7_
- [ ] 8. Verification: deliberate-bug checks, full `npx vitest run`, `npm run typecheck`.

## Deliberate-bug checks

(filled in during task 8)
