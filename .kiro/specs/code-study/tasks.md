# Code study: tasks

- [x] 1. Zod schemas for the GitHub file list and `package.json` (`src/lib/schemas.ts`)
- [x] 2. Paths, exclusions, folder map, manifest reading, entry points and file choice (`src/lib/codeStudyPaths.ts`)
- [x] 3. Redaction, symbols, binary check and license identifier (`src/lib/codeStudyText.ts`)
- [x] 4. Plan and report, with the report schema (`src/lib/codeStudy.ts`)
- [x] 5. `CODE_STUDY.md` renderer (`src/lib/codeStudyMarkdown.ts`)
- [x] 6. GitHub methods for the file list and single files (`src/server/github.ts`)
- [x] 7. Service, engine wiring, route and instance handler
- [x] 8. Client part loader, card, and report page section (`src/components/CodeStudy.tsx`, `DeathCertificate.tsx`, `reportParts.ts`)
- [x] 9. Section id and ghost line (`src/lib/copy.ts`, `src/components/Section.tsx`)
- [x] 10. Unit, property, service and card tests for Standard mode
- [x] 11. Updated the tests that list the sections, and the ReportView call count
- [x] 12. Documentation: README, Devpost text, Kiro write-up, readiness checklist, roadmap status, product steering, Rebirth spec task 13
- [x] 13. Three modes, byte budget, time limit, file cache and a 4 MB cap on the file list (`MODE_LIMITS`, `codeStudyService.ts`, `github.ts`)
- [x] 14. Deep route with its own rate limit and a body schema (`/api/report/code/deep`, `routeHandler.ts`, `engine.ts`)
- [x] 15. Workspace discovery for npm and pnpm, per-package entry points, round-robin file choice, and bootstrap, API and data tiers
- [x] 16. Architecture overview from folder names, packages table, and coverage table in `CODE_STUDY.md`
- [x] 17. Buttons for Deep and Extensive in the card, with a failure message that says what to do next
- [x] 18. Fixed: an entry-point list over 200 failed report validation. It is now cut with a note
- [x] 19. Tests for modes, workspaces, glob matching, the budget and time limits, the oversized file list, the deep request, the limiter, the buttons and the part loader. Two deliberate bugs (a missing file limit and a missing workspace exclusion) were caught by tests
- [ ] 20. Not built: Python, Go and Rust entry points from manifests (`[project.scripts]`, `[[bin]]`), Cargo and Lerna workspaces, mapping generated output to source, AI analysis of the code, line ranges for anything but single lines, and the Rebirth prompt using the study's output
- [ ] 21. Not done: a live run on a real repository, a timing measurement, a check of the host's function time limit, and the `security-reviewer` and `test-reviewer` review

## Status update: review fixes

Tasks 1 to 19 are built. The security review and the test review of this session produced the open items below. Each one is a coding change. Requirement numbers refer to requirements.md. Task 21 is still open for its live-run and timing parts. Its review part is done, and the findings are tasks 22 to 37.

- [x] 22. Escape bare URLs in escapeMd (src/lib/codeStudyMarkdown.ts:12): escape ":" before "//" and "." in "www.". Add a test that an https:// sample and a www. sample in a symbol quote and in a dependency name are not rendered as autolinks. (Requirement 2, 18)
- [x] 23. Percent-encode ( ) ! * ' in encodePath (src/lib/codeStudyMarkdown.ts:19), and test that a path containing ")" gives a complete link. (Requirement 2, 21)
- [x] 24. Redact dependency ranges before export and in the report (src/lib/codeStudy.ts planStudy, where the manifest is built), with a test that a credential inside a git+https range is redacted. (Requirement 18)
- [x] 25. Validate the workspaces field of the root package.json with a Zod schema, replacing the manual checks in discoverWorkspaces (src/lib/codeStudyPaths.ts:405). Project rule: Zod at every trust boundary. (Requirement 9)
- [x] 26. Replace the silent catch around the workspaces JSON.parse (src/lib/codeStudyPaths.ts:409) with a typed result that planStudy turns into a note. (Requirement 9)
- [x] 27. Cap the package directories checked in discoverWorkspaces at 2,000, counting the rest as not matched (src/lib/codeStudyPaths.ts:431), with a test at the cap. (Requirement 9)
- [x] 28. Remove the quadratic regexes: comment stripping (src/lib/codeStudyPaths.ts:372) and pnpm item parsing (src/lib/codeStudyPaths.ts:378). Cap each line at 2,000 characters before redaction (src/lib/codeStudyText.ts:21). Test with a 40 KB line of spaces against a 500 ms limit. (Requirement 8, 18)
- [x] 29. Catch only stream read errors in readFileCapped (src/server/github.ts:188) and in the fetchTree stream read (src/server/github.ts:566). Rethrow every other error. (Requirement 17, 24)
- [x] 30. Lower the Deep shared ceiling to 2 a minute (src/server/engine.ts:119), and give /api/report/code its own shared ceiling of about 15 a minute (src/server/engine.ts:150). Requirement 6 states 5 a minute across all callers, so requirement 6 was changed in the same edit. The per-IP limits are 2 (Deep) and 10 (Standard), so each per-IP limit binds below its shared ceiling. (Requirement 6, 22)
- [x] 31. Add src/server/github.codeStudy.test.ts. fetchTree: 404, 403, 429, malformed JSON, non-JSON, network error, and a body over 4 MB by header and by stream. fetchRepoFile: 404, 429, network error, and an unsafe path that makes no request. (Requirement 7, 17, 24)
- [x] 32. Service tests: .env, a lockfile and a binary file are never requested; the root package.json is the first file request; a 500 on the tree is attempted exactly three times. (Requirement 8, 11, 24)
- [x] 33. Mode tests: Go cmd main, src/main.rs and a top-level main.py are inferred; an index file in a workspace package is uncertain; the note naming unread packages is present. (Requirement 9, 14, 15)
- [x] 34. Property tests: readPackageManifest never throws and declares only safe paths; discoverWorkspaces never exceeds its limit or returns an excluded directory; treeFiles counts equal the blob count; finishStudy coverage adds up. (Requirement 7, 9, 13, 21, 22)
- [x] 35. Card and notes tests: a path containing "<img src=x>" renders as text; the notes say nothing in the repository was run; the symbol note says the list is approximate. (Requirement 3, 19)
- [x] 36. Isolation test: no file in src/lib/codeStudy*.ts imports from @/server or calls fetch. Project rule: pure logic lives in src/lib. (Requirement 3)
- [x] 37. Add correctness properties P1 to Pn and a deliberate-bug section to design.md, so later reviews cite property IDs. (Spec gap found by the test review)