# Tasks: Own dependencies

- [x] 1. `src/lib/ownDependencies.ts` and tests, properties P1 to P8 (21 tests). _Requirements 2, 3_
- [x] 2. `src/server/ownDependenciesService.ts` and tests with a fake GitHub, registry and OSV (14 tests). _Requirements 1, 2_
- [x] 3. Route, handler, engine wiring, route test. _Requirement 1_
- [x] 4. `reportParts` loader, `OwnDependencies.tsx`, mounted in `EcosystemRecord`, component test with axe (10 tests). _Requirement 4_
- [x] 5. Deliberate-bug checks: 8 run, 8 caught (P1 current on differing versions, P2 unknown latest treated as known, P6 failed OSV read shown as none, the 25-row bound, private package looked up, failed OSV counted as complete, incomplete answer cached, list open by default). The log-safety test was too weak at first and was tightened to check every log line's shape.
- [x] 6. Full run: 148 files, 2,518 tests pass. Typecheck clean. Lint 0 errors, 3 warnings. Build passes. Live run on tj/co and expressjs/express through the built site, and a browser check of the block on the real report page.

Live results and limits found: a range (for example `^2.0.0`) can name a version newer than the registry default (`accepts` ^2.0.0 against default 1.3.8), so the default alone never says a range is outdated. The row says "default", not "latest". Repositories without a lockfile give ranges only, so no advisory check runs on them.