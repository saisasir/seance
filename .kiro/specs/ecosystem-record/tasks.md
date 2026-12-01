# Tasks: Ecosystem record

- [x] 1. Schemas, `mapWithLimit` and the pure record builder. _Requirements 2, 3_ `schemas.ts`, `concurrency.ts`, `ecosystem.ts`, tests with P1-P9.
- [x] 2. deps.dev and npm clients. _Requirement 1_ `depsDev.ts`, `npmDownloads.ts`, tests with a fake fetch: success, 404, 429, 5xx, malformed body, timeout, redirect, cache.
- [x] 3. Service, route, wiring. _Requirement 4.1-4.4_ `ecosystemService.ts`, `engine.ts`, `instances.ts`, `api/report/ecosystem/route.ts`, tests.
- [x] 4. UI. _Requirement 4.5-4.6_ `EcosystemRecord.tsx`, `reportParts.ts`, copy, mounting, section-count tests updated.
- [x] 5. Plan evidence. _Requirement 5_ `evidence.ts`, `recoveryPlanService.ts`, tests.
- [x] 6. Verification. Deliberate-bug checks, `security-reviewer`, `test-reviewer`, `npm test`, `npm run typecheck`, `npm run build`.
