# Tasks: Séance AI autopsy

- [x] 1. Core engine: add `description` and `recentIssueTitles` to VitalSigns. _Requirements: 1.4_
- [x] 2. `Autopsy` schema and parser (`src/lib/autopsy.ts`)
  - [x] 2.1 Schema, fence stripping, parse with error text. _Requirements: 2, 5.1_
  - [x] 2.2 Unit tests and property P1.
- [x] 3. Prompt builder (`src/lib/autopsyPrompt.ts`)
  - [x] 3.1 System prompt, escaping, limits, retry message. _Requirements: 1, 3, 4_
  - [x] 3.2 Unit tests and properties P3, P4.
- [x] 4. RESURRECT.md generator (`src/lib/resurrect.ts`)
  - [x] 4.1 Implement. _Requirements: 8_
  - [x] 4.2 Unit test and property P2.
- [x] 5. Anthropic client (`src/server/anthropic.ts`) with model options and a 30-second timeout. _Requirements: 5.4, 6_
- [x] 6. Autopsy generator with one retry, and the autopsy service with its cache. _Requirements: 5, 7.2, 7.3_
- [x] 7. Generic route handler, `POST /api/autopsy`, and the shared rate limiter. _Requirements: 7_
- [x] 8. Mocked AI tests: valid, code fences, invalid then valid, invalid twice, injection README, transport errors. Route tests.
- [x] 9. Verify: `tsc --noEmit`, `vitest run`, `next build`.
