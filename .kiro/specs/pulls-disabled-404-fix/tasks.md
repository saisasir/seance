# Implementation Plan

- [x] 1. Write bug condition exploration tests
  - **Property 1: Bug Condition** - Disabled pull requests give an empty pulls list
  - **CRITICAL**: These tests MUST FAIL on unfixed code. The failure confirms the bug exists
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: These tests encode the expected behavior. They will validate the fix when they pass after implementation
  - **GOAL**: Surface counterexamples that show the pulls handler turns a pulls 404 into `GitHubError("UPSTREAM_ERROR", 404)` and a 502 from the routes
  - **Scoped PBT Approach**: The bug is deterministic, so scope the property to `isBugCondition(input)`: `repo` answers 200 with a body `gitHubRepoSchema` accepts AND `pulls` answers 404
  - Create the new file `src/server/github.pullsDisabled.test.ts`. Do not edit any existing test file
  - Use `fakeGitHub`, `json`, `status`, `delayed` from `test/fakeGitHub.ts` and `repoMeta`, `commitAt`, `daysAgo`, `NOW` from `test/fixtures.ts`. No test touches the real network
  - Add a shared pell-like fixture: `fakeGitHub({ repo: json(repoMeta({ open_issues_count: 0 })), issues: status(410), pulls: status(404) })`
  - Unit test: `createGitHubClient({ fetch: fake.fetch }).fetchSnapshot(...)` on the pell-like fake resolves with `pulls: []` and `issues: []`
  - Unit test: `computeVitalSigns({ owner: "acme", repo: "widget" }, snap, NOW)` on that snapshot gives backlog `{ openIssues: 0, openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }`, a status in `["alive", "complete", "dead"]`, and `vitalSignsSchema.safeParse(v).success === true`
  - Unit test: the same with `repoMeta({ open_issues_count: 7 })` gives `openIssues: 7` and `openPullRequests: 0`
  - Property test with `fc.assert(fc.asyncProperty(...))`: generate `open_issues_count` with `fc.nat({ max: 10_000 })` and the issues reply as either the default reply or `status(410)`, with pulls fixed at `status(404)`. Assert `snap.pulls` equals `[]`, backlog equals `{ openIssues: max(0, open_issues_count), openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }`, the status is `alive`, `complete`, or `dead`, and `vitalSignsSchema` accepts the result (expectedBehavior from the Fix Checking pseudocode in design)
  - Integration test, POST /api/vitals: build `createVitalsService({ github: createGitHubClient({ fetch: fake.fetch }), cache, now, log })` and `createVitalsHandler({ service, limiter, log })` the same way `src/server/vitalsHandler.test.ts` does. Assert status 200, a `vitalSignsSchema`-valid body, and that `log` was never called with `vitals: GitHub UPSTREAM_ERROR status=404`
  - Integration test, POST /api/autopsy: build the route like `setup()` in `src/server/autopsyHardening.test.ts` (`createAutopsyService`, `createUrlRouteHandler`, a stub `AnthropicClient` returning `validAutopsy()`), passing `createGitHubClient({ fetch: fake.fetch })` as `github`. Assert status 200, a `reportSchema`-valid body, and `vitals.backlog.openPullRequests === 0`
  - Run `npx vitest run src/server/github.pullsDisabled.test.ts` on UNFIXED code
  - **EXPECTED OUTCOME**: Tests FAIL. `fetchSnapshot` rejects with `GitHubError { code: "UPSTREAM_ERROR", status: 404 }`, and the vitals and autopsy handlers answer 502 with code `UPSTREAM_ERROR` and the message "GitHub sent back a garbled message from beyond. Try again in a few minutes."
  - If any test fails for a different reason (a schema error, a different code or status, a wiring mistake in the test), stop and revisit the root cause analysis before fixing
  - Document the counterexamples found in the task notes
  - Mark task complete when the tests are written, run, and the failure for the expected reason is documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Every non-404 pulls answer behaves as before
  - **IMPORTANT**: Follow observation-first methodology. Run each case on UNFIXED code, observe the result, and assert that result
  - Add these tests to `src/server/github.pullsDisabled.test.ts`, using only `test/fakeGitHub.ts` and `test/fixtures.ts`, with no real network
  - Scope: inputs where `isBugCondition(input)` is false, meaning the metadata request does not succeed or pulls answers anything other than 404
  - `it.each` table of `[name, overrides, code, status]`, the same shape as the typed-errors table in `src/server/github.test.ts`:
    - `repo: status(404), pulls: status(404)` gives `REPO_NOT_FOUND` 404, and also with `repo: delayed(20, status(404))` so metadata still wins when pulls answers first (3.1)
    - `commits: status(403), pulls: status(404)` gives `GITHUB_RATE_LIMITED` 403, because commits comes before pulls in the priority order (3.2)
    - pulls 403 and pulls 429 give `GITHUB_RATE_LIMITED` with that status (3.3)
    - pulls 401, 410, 422, 500 give `UPSTREAM_ERROR` with that status (3.4)
    - pulls `json([{ created_at: 42 }])` and pulls `() => new Response("<html>")` give `UPSTREAM_ERROR` with status 200 (3.5)
  - Network failure test: a `FetchFn` that throws `TypeError("fetch failed")` for the `/pulls` URL and delegates every other URL to `fakeGitHub().fetch` gives `NETWORK_ERROR` with status `null` (3.6)
  - Other empty-data cases: `commits: status(409), issues: status(410), readme: status(404)` with a healthy pulls reply gives `commits: []`, `issues: []`, `readme: null` (3.8)
  - No-secrets test: with `token: "secret-token"`, the pulls 403 error's message and cause do not contain the token (3.10)
  - Property test: `fc.integer({ min: 400, max: 599 }).filter((s) => s !== 404)` for the pulls status, all other endpoints healthy. Assert the rejection is a `GitHubError` whose code is `GITHUB_RATE_LIMITED` for 403 and 429 and `UPSTREAM_ERROR` otherwise, and whose status is the generated status (oracle is the old `fail()` mapping written out in the test) (3.3, 3.4)
  - Property test: generate 0 to `PULL_LIMIT` pull requests with `created_at` from `fc.date({ min: new Date("2008-01-01"), max: NOW })` as ISO strings, served with `json(list)`. Assert `snap.pulls` equals the list and `computeVitalSigns(...).backlog` equals `backlogFrom(snap.repo, list, NOW)` (3.7)
  - Leave redirects and the token host check (3.9) to the existing tests in `src/server/github.test.ts`, which must keep passing unedited
  - Run `npx vitest run src/server/github.pullsDisabled.test.ts` on UNFIXED code
  - **EXPECTED OUTCOME**: All Property 2 tests PASS. This confirms the baseline behavior to preserve. If one fails, fix the test's oracle to match the observed behavior, not the code
  - Mark task complete when the tests are written, run, and passing on unfixed code
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

- [x] 3. Fix the pulls 404 handling for repositories with pull requests disabled

  - [x] 3.1 Implement the fix in `src/server/github.ts`
    - In `fetchSnapshot`, in the `.then` handler on `pullsP` (around lines 130-136), add `if (res.status === 404) return []; // Pull requests are disabled.` on the line before `if (!res.ok) fail(res);`
    - Change no other line: not `get()`, `fail()`, `parseJson()`, the other handlers, the `allSettled` priority order, the schemas, `src/lib`, services, or routes
    - _Bug_Condition: isBugCondition(input) where input.repo.status = 200 AND gitHubRepoSchema accepts input.repo.body AND input.pulls.status = 404_
    - _Expected_Behavior: snap.pulls = [] and backlog = { openIssues: max(0, open_issues_count), openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }, status in alive/complete/dead, vitalSignsSchema accepts the result (Property 1 in design)_
    - _Preservation: every input outside C gives the same snapshot or the same GitHubError code and status as before (Preservation Requirements in design)_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x] 3.2 Add the new pulls-404 priority-order case to the new test file
    - In `src/server/github.pullsDisabled.test.ts`, add: `pulls: status(404), forks: status(500)` gives `UPSTREAM_ERROR` 500 from forks
    - This is the existing priority rule applied to the new outcome, so it fails on unfixed code (pulls 404 used to win) and passes after the fix
    - _Requirements: 2.1, 3.2_

  - [x] 3.3 Verify bug condition exploration tests now pass
    - **Property 1: Expected Behavior** - Disabled pull requests give an empty pulls list
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new tests
    - Also confirm the vitals handler response body does not contain `"secret-token"` when the client is built with that token
    - Run `npx vitest run src/server/github.pullsDisabled.test.ts`
    - **EXPECTED OUTCOME**: Property 1 tests PASS (confirms the bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.10_

  - [x] 3.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Every non-404 pulls answer behaves as before
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests
    - Run `npx vitest run src/server/github.pullsDisabled.test.ts`
    - **EXPECTED OUTCOME**: Property 2 tests PASS (confirms no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

- [x] 4. Update the spec docs for the new pulls 404 rule
  - In `.kiro/specs/core-engine/design.md`, GitHub requests table, append to the "Open pull requests" row: "404 means pull requests are disabled, so the result is `[]`."
  - In `.kiro/specs/core-engine/requirements.md`, Requirement 2, append criterion 14: "WHEN the pull requests request returns 404 (pull requests disabled) THE Engine SHALL record zero open pull requests and SHALL NOT fail." Do not renumber criteria 1-13; `core-engine/design.md` cites "Requirement 2.12" for the priority order
  - In `.kiro/specs/status-and-hardening/design.md`, Status classification table, append to the `openPullRequestCount`, `daysSinceOldestOpenPullRequest` row: "A 404 means pull requests are disabled, so both signals are 0 and `null`."
  - _Requirements: 2.1, 2.2_

- [x] 5. Checkpoint - Ensure all tests and builds pass
  - Run `npx tsc --noEmit` and confirm no type errors
  - Run `npx vitest run` and confirm every test passes, the total test count is above 668, and no existing test file was edited or deleted (check with `git status` and `git diff --stat` that only `src/server/github.ts`, the new test file, and the three spec docs changed)
  - Run `npx next build` and confirm it succeeds
  - Run `npm run benchmark -- jaredreich/pell` and confirm a normal row (status, score, label, reason) with no `vitals: GitHub UPSTREAM_ERROR status=404` line and no `error: UPSTREAM_ERROR`. This uses the live GitHub API and needs `GITHUB_TOKEN` or the anonymous limit
  - Ensure all tests pass, ask the user if questions arise
  - _Requirements: 1.5, 2.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_
