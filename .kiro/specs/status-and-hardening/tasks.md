# Tasks: Séance status and hardening

- [x] 1. Verify GitHub behavior: redirects for renamed repos, fork parent/source, `repo:` search (and its 422), and a complete example repo.
- [x] 2. README signals (`src/lib/readmeSignal.ts`) with tests and P9. _Group 4_
- [x] 3. `classifyStatus` (`src/lib/status.ts`) with tests and P1-P4. _Requirements 1.1, 1.2_
- [x] 4. Score: recency 25, no backlog 15, complete label. P5 and the existing score properties. _Requirement 1.3_
- [x] 5. Schemas and VitalSigns: real commits, bots, backlog, status, fork, rename, README signal. P6. _Requirements 1.4, 2.1, 2.2, 2.4_
- [x] 6. GitHub client: manual redirects, open pull requests, fork fields, repository search. _Requirements 2.4, 3.2_
- [x] 7. AI checks: date check (P7), complete override, alternatives verification (P8), prompt changes. _Group 3_
- [x] 8. Daily cap (P10), `DAILY_LIMIT`, Retry-After, UI error screen. _Requirement 5.1_
- [x] 9. Saved example reports, fallback, and `scripts/generate-samples.ts`. _Requirement 5.2_
- [x] 10. `/api/health` and the one-time production warning. _Requirement 5.3_
- [x] 11. UI: status badge and reasons, calm layout, notices, sampling notes, score breakdown, verified alternatives, new examples. _Requirements 1.5, 2.2, 2.3, 3.2, Group 6_
- [x] 12. Benchmark: `benchmark/repos.json`, `benchmark/run.ts`. _Group 6_
- [x] 13. Update the core-engine, ai-autopsy, and seance-ui specs.
- [x] 14. Verify: `tsc`, `vitest`, `next build`, live checks of renamed and fork repos, benchmark on 3 repos.
- [x] 15. **Manual:** run `npm run samples` with the AI key for the chosen provider set, review, and commit the three JSON files. Done on 2026-11-30 with Google Gemini: atom/atom (dead, 30), ariya/phantomjs (dead, 33) and douglascrockford/JSON-js (complete, 62), each with the coroner's notes and verified alternatives. Still to do by hand: commit them.
- [ ] 16. **Manual:** label the TODO rows in `benchmark/repos.json`, run `npm run benchmark`, and tune the README phrases if needed. **Partly done:** 12 of 15 rows are labeled and all 12 match (0 errors, run on 2026-11-30). Three rows still need a human label: jaredreich/pell, spencertipping/jit-tutorial and ruanyf/webpack-demos. No README phrase needed tuning.
