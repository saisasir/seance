# Pulls Disabled 404 Fix Bugfix Design

## Overview

GitHub answers `GET /repos/{o}/{r}/pulls` with 404 Not Found when a repository has pull requests turned off (`has_pull_requests=false`). This was confirmed live on jaredreich/pell on 2026-11-29. In `src/server/github.ts`, the pulls handler inside `fetchSnapshot` treats every non-2xx answer as fatal (`if (!res.ok) fail(res);`), so the 404 becomes `GitHubError("UPSTREAM_ERROR", 404)`. The whole snapshot fails, POST /api/vitals and POST /api/autopsy answer 502, and the UI tells the user to try again later, which never helps.

The fix is one line in one handler: `if (res.status === 404) return [];` before `if (!res.ok) fail(res);`, with a short comment. This is the same pattern the client already uses for "feature disabled or empty" answers: commits 409 (empty repository), issues 410 (issues disabled), and README 404 (no README). A repository that really does not exist still fails with `REPO_NOT_FOUND`, because the metadata request answers 404 too and `fetchSnapshot` reports metadata errors first (fixed `allSettled` priority order: metadata, commits, issues, pulls, forks, README).

Out of scope: any other endpoint, the redirect logic in `get()`, the error priority order, the status mapping in `fail()`, and the schemas. No `has_pull_requests` field is added to `gitHubRepoSchema`, because the 404 mapping alone covers the case. The zenazn/goji "superseded by" classification question is not part of this fix.

## Glossary

- **Bug_Condition (C)**: The repository metadata request succeeds (200 with a valid body) AND the open pull requests request returns 404.
- **Property (P)**: For inputs in C, `fetchSnapshot` resolves with `pulls: []`, and vital signs show zero open pull requests, with status and Revival Score computed from the other signals.
- **Preservation**: Every input outside C produces exactly the same snapshot or the same typed error as before the fix.
- **F / F'**: `fetchSnapshot` before and after the fix.
- **fetchSnapshot**: The method in `src/server/github.ts` (returned by `createGitHubClient`) that runs six GitHub requests in parallel and builds a `RepoSnapshot`.
- **pulls handler**: The `.then` callback on `pullsP` in `fetchSnapshot`, `src/server/github.ts` lines 130-136.
- **fail(res)**: The helper in `src/server/github.ts` that maps 403 and 429 to `GITHUB_RATE_LIMITED` and every other non-2xx status to `UPSTREAM_ERROR`.
- **backlogFrom**: The function in `src/lib/vitals.ts` (lines 112-123) that turns repo metadata and the pulls list into `VitalSigns["backlog"]`: `openIssues`, `openPullRequests`, `pullRequestLimitReached`, `daysSinceOldestOpenPullRequest`.
- **PULL_LIMIT**: 100, the page size for the pulls request, exported from `src/lib/vitals.ts`.
- **fakeGitHub**: The test double in `test/fakeGitHub.ts`. It routes each URL to a per-endpoint `Reply` (`repo`, `commits`, `issues`, `pulls`, `forks`, `readme`, `search`) and never touches the network. Helpers: `json(body, status)`, `status(code)`, `delayed(ms, reply)`, `redirect(location, code)`.

## Bug Details

### Bug Condition

The bug manifests when GitHub confirms the repository exists (metadata 200) but answers the open pull requests request with 404 because pull requests are disabled. The pulls handler has no endpoint-specific case for 404, so it falls through to `fail(res)`, which throws `UPSTREAM_ERROR` with status 404. `fetchSnapshot` then rethrows that error from the `p` slot of `Promise.allSettled`, because the metadata, commits, and issues slots all succeeded.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type GitHubAnswers
         (one reply per endpoint: repo, commits, issues, pulls, forks, readme,
          each a status code and a body, or a network failure)
  OUTPUT: boolean

  RETURN input.repo.status = 200
         AND gitHubRepoSchema accepts input.repo.body
         AND input.pulls.status = 404
END FUNCTION
```

On the unfixed code, every input with `isBugCondition(input) = true` whose commits and issues replies are healthy (or 409 / 410) ends with `GitHubError { code: "UPSTREAM_ERROR", status: 404 }`. If commits or issues also fail, their error wins by the priority order, and that stays true after the fix.

### Examples

- jaredreich/pell (live, 2026-11-29): metadata 200 with `has_pull_requests=false`, `has_issues=false`, `open_issues_count=0`; commits, forks, README 200; issues 410; pulls 404 `{"message":"Not Found"}`. Expected: a snapshot with `pulls: []` and `issues: []`, and backlog `{ openIssues: 0, openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }`. Actual: `UPSTREAM_ERROR` status 404.
- POST /api/vitals for the same repository. Expected: 200 with schema-valid VitalSigns. Actual: 502 `{ "error": { "code": "UPSTREAM_ERROR", "message": "GitHub sent back a garbled message from beyond. Try again in a few minutes." } }`, and the log line `vitals: GitHub UPSTREAM_ERROR status=404`.
- `npm run benchmark -- jaredreich/pell`. Expected: a normal row with status, score, label, and reason. Actual: `vitals: GitHub UPSTREAM_ERROR status=404` on stderr, the row shows `error: UPSTREAM_ERROR`, and the script exits 1.
- Edge case: metadata 200 with `open_issues_count: 7` and pulls 404. Expected: `openIssues: 7` (7 minus 0 pulls), `openPullRequests: 0`.
- Edge case, outside C: metadata 404 and pulls 404 (the repository does not exist). Expected before and after the fix: `REPO_NOT_FOUND` with status 404.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Metadata 404 fails with `REPO_NOT_FOUND`, also when pulls returns 404 (Requirement 3.1).
- When more than one request fails, the reported error is the first failure in the order metadata, commits, issues, pulls, forks, README (Requirement 3.2). After the fix a pulls 404 is no longer a failure, so a later failure (for example forks 500) is now the one reported. That is the existing rule applied to the new outcome, not a change to the rule.
- Pulls 403 and 429 fail with `GITHUB_RATE_LIMITED` (Requirement 3.3).
- Pulls with any other non-2xx status except 404 (for example 401, 410, 422, 500, 503) fails with `UPSTREAM_ERROR` and that status (Requirement 3.4).
- Pulls 200 with a body that `gitHubPullsSchema` rejects, or that is not JSON, fails with `UPSTREAM_ERROR` (Requirement 3.5).
- A thrown fetch or a 10-second timeout fails with `NETWORK_ERROR` (Requirement 3.6).
- Pulls 200 with a valid list gives the same `snapshot.pulls`, the same backlog numbers, status, and Revival Score as before (Requirement 3.7).
- Commits 409, issues 410, and README 404 still mean no commits, no issues, and no README (Requirement 3.8).
- `get()` is untouched: manual redirects, only to the API origin, at most 3 hops, the token only on api.github.com, and the same timeout per request (Requirement 3.9).
- Errors never contain the token, and the response body is never copied into an error (Requirement 3.10).

**Scope:**
All inputs where the metadata request does not succeed, or where the pulls request returns anything other than 404, must be completely unaffected by this fix. This includes:
- Metadata failures of any kind (404, 403, 429, 5xx, bad body, network failure), whatever pulls returns
- Pulls answers of 200 (valid or invalid body), 403, 429, and every non-2xx status other than 404
- Network failures and timeouts on any request
- Redirects (renamed repositories) and `searchRepositories`, which shares `get()` and `fail()` but not the pulls handler

## Hypothesized Root Cause

The root cause is known from the code and the live check, not guessed:

1. **Missing endpoint-specific case in the pulls handler** (confirmed): `src/server/github.ts` lines 130-136 call `fail(res)` for every non-2xx status. The commits, issues, and README handlers each check their "disabled or empty" status before `fail(res)`; the pulls handler, added later by status-and-hardening, has no such check.
   - GitHub documents 404 for `/pulls` only as "Resource not found", and returns it for repositories with pull requests disabled (verified on jaredreich/pell).
   - `fail()` maps 404 to `UPSTREAM_ERROR`, because only metadata 404 is special-cased as `REPO_NOT_FOUND`.

2. **Error propagation through allSettled** (confirmed, working as designed): `fetchSnapshot` rethrows the first rejected slot in fixed order. With metadata, commits, and issues healthy, the pulls rejection is the one thrown. No change is needed here.

3. **Service and route mapping** (confirmed, working as designed): `createVitalsService` (`src/server/vitalsService.ts`) turns the `GitHubError` into `EngineError("UPSTREAM_ERROR")` and logs `vitals: GitHub UPSTREAM_ERROR status=404`; the route handlers map that to 502. These layers report the client's error faithfully and need no change.

4. **Not a schema problem** (ruled out): `gitHubRepoSchema` does not need `has_pull_requests`. The fix does not depend on knowing why the 404 happened, because the metadata request has already proved the repository exists.

Known limitation, accepted by Requirement 2.2: if a repository has pull requests disabled while GitHub still counts old open pull requests in `open_issues_count`, `openIssues` (computed as `open_issues_count - 0`) would include them. jaredreich/pell has `open_issues_count=0`, so this does not apply to the observed case.

## Correctness Properties

Property 1: Bug Condition - Disabled pull requests give an empty pulls list

_For any_ set of GitHub answers where the bug condition holds (isBugCondition returns true) and commits, issues, forks, and README are otherwise healthy (including commits 409, issues 410, and README 404), the fixed `fetchSnapshot` SHALL resolve with `pulls: []` instead of throwing, and `computeVitalSigns` on that snapshot SHALL give backlog `{ openIssues: max(0, open_issues_count), openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }`, a status of `alive`, `complete`, or `dead`, and a result that `vitalSignsSchema` accepts. POST /api/vitals and POST /api/autopsy SHALL answer 200 for such a repository.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5**

Property 2: Preservation - Every non-404 pulls answer behaves as before

_For any_ set of GitHub answers where the bug condition does NOT hold (isBugCondition returns false), the fixed `fetchSnapshot` SHALL produce the same result as the original: the same snapshot for healthy answers, or a `GitHubError` with the same code and status. In particular, a pulls status in 400-599 other than 404 SHALL give `GITHUB_RATE_LIMITED` for 403 and 429 and `UPSTREAM_ERROR` otherwise; metadata 404 SHALL give `REPO_NOT_FOUND` whatever pulls returns; a malformed pulls body SHALL give `UPSTREAM_ERROR`; a network failure SHALL give `NETWORK_ERROR`; and a valid pulls list SHALL give the same `pulls` and backlog numbers.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10**

## Fix Implementation

### Changes Required

The root cause is confirmed, so the change is small and local.

**File**: `src/server/github.ts`

**Function**: `createGitHubClient` → `fetchSnapshot`, pulls handler (lines 130-136)

**Specific Changes**:
1. **Map pulls 404 to an empty list**: Add one line before `if (!res.ok) fail(res);`:
   ```ts
   if (res.status === 404) return []; // Pull requests are disabled.
   ```
   - The comment matches the style of the existing `// Empty repository.`, `// Issues are disabled.`, and `// No README.` comments.
   - The return type stays `GitHubPull[]`, so `RepoSnapshot` and everything downstream compile unchanged.
   - No other line in `github.ts` changes: not `get()`, not `fail()`, not `parseJson()`, not the other handlers, not the `allSettled` order.

2. **No changes to `src/lib`, `src/components`, schemas, services, or routes**: `backlogFrom` already handles an empty list (`openPullRequests: 0`, `pullRequestLimitReached: false`, `daysSinceOldestOpenPullRequest: null`), and the status rules and Revival Score already handle zero open pull requests.

3. **Docs, `.kiro/specs/core-engine/design.md`**: In the GitHub requests table, append to the "Open pull requests" row: "404 means pull requests are disabled, so the result is `[]`."

4. **Docs, `.kiro/specs/core-engine/requirements.md`, Requirement 2**: Add an acceptance criterion: "WHEN the pull requests request returns 404 (pull requests disabled) THE Engine SHALL record zero open pull requests and SHALL NOT fail." Append it as criterion 14 so the existing numbers stay stable; `core-engine/design.md` line 63 cites "Requirement 2.12" for the priority order, and renumbering would break that reference.

5. **Docs, `.kiro/specs/status-and-hardening/design.md`**: In the Status classification table, extend the `openPullRequestCount`, `daysSinceOldestOpenPullRequest` row (line 42) with one sentence: "A 404 means pull requests are disabled, so both signals are 0 and `null`."

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bug on unfixed code, then verify the fix works correctly and preserves existing behavior.

All new tests go in a new file, `src/server/github.pullsDisabled.test.ts`, so no existing test file is edited, weakened, or deleted. All GitHub traffic goes through `fakeGitHub` from `test/fakeGitHub.ts` (with `json`, `status`, `delayed`, `redirect`) and fixtures from `test/fixtures.ts` (`repoMeta`, `commitAt`, `daysAgo`, `NOW`). No test touches the real network. Property tests use fast-check with `fc.assert(fc.asyncProperty(...))`.

A shared fixture mirrors jaredreich/pell: `fakeGitHub({ repo: json(repoMeta({ open_issues_count: 0 })), issues: status(410), pulls: status(404) })`.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm or refute the root cause analysis. If we refute, we will need to re-hypothesize.

**Test Plan**: Write the Property 1 tests first and run `npx vitest run src/server/github.pullsDisabled.test.ts` on the UNFIXED code. Each should fail with the error below, which confirms that the pulls handler, not another layer, causes the failure.

**Test Cases**:
1. **Snapshot with pulls 404**: The pell-like fake. Assert `fetchSnapshot` resolves with `pulls: []` and `issues: []` (will fail on unfixed code).
2. **Backlog for pulls 404**: Run `computeVitalSigns({ owner: "acme", repo: "widget" }, snap, NOW)` on that snapshot. Assert backlog `{ openIssues: 0, openPullRequests: 0, pullRequestLimitReached: false, daysSinceOldestOpenPullRequest: null }`, a status in `["alive", "complete", "dead"]`, and `vitalSignsSchema.safeParse(v).success === true`. Repeat with `open_issues_count: 7` and assert `openIssues: 7` (will fail on unfixed code).
3. **POST /api/vitals with pulls 404**: Build `createVitalsService({ github: createGitHubClient({ fetch: fake.fetch }), cache, now, log })` and `createVitalsHandler({ service, limiter, log })` the same way `src/server/vitalsHandler.test.ts` does, but with the real GitHub client on the fake fetch. Assert status 200, a `vitalSignsSchema`-valid body, and that `log` was never called with `vitals: GitHub UPSTREAM_ERROR status=404` (will fail on unfixed code).
4. **POST /api/autopsy with pulls 404**: Build the autopsy route like the `setup()` in `src/server/autopsyHardening.test.ts` (`createAutopsyService`, `createUrlRouteHandler`, a stub `AnthropicClient` that returns `validAutopsy()`), but pass `createGitHubClient({ fetch: fake.fetch })` as `github`. Assert status 200 and a `reportSchema`-valid body with `vitals.backlog.openPullRequests === 0` (will fail on unfixed code).

**Expected Counterexamples**:
- `fetchSnapshot` rejects with `GitHubError { code: "UPSTREAM_ERROR", status: 404 }`.
- The vitals handler answers 502 with `{ error: { code: "UPSTREAM_ERROR", message: "GitHub sent back a garbled message from beyond. Try again in a few minutes." } }`, and `log` records `vitals: GitHub UPSTREAM_ERROR status=404`.
- If the failure is anything else (for example a schema error or a different status), the root cause analysis is wrong and must be revisited before fixing.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed function produces the expected behavior.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  snap := fetchSnapshot_fixed(input)
  v := computeVitalSigns(ref, snap, NOW)
  ASSERT snap.pulls = []
  ASSERT v.backlog = { openIssues: max(0, input.repo.open_issues_count),
                       openPullRequests: 0,
                       pullRequestLimitReached: false,
                       daysSinceOldestOpenPullRequest: null }
  ASSERT v.status IN ["alive", "complete", "dead"]
  ASSERT vitalSignsSchema accepts v
END FOR
```

As a property test, generate `open_issues_count` with `fc.nat({ max: 10_000 })` and `issues` as either the default reply or `status(410)`, with pulls fixed at `status(404)`.

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed function produces the same result as the original function.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT fetchSnapshot_original(input) = fetchSnapshot_fixed(input)
END FOR
```

The original function cannot run next to the fixed one, so the oracle is the old mapping written out in the test: for pulls status `s` in 400-599, `s = 403 OR s = 429` gives `GITHUB_RATE_LIMITED`, any other `s` gives `UPSTREAM_ERROR`, and the error status is `s`. For a valid pulls list, the oracle is the generated list itself and `backlogFrom(repo, list, NOW)`.

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: Run the preservation tests on the UNFIXED code first. They must all pass there, which shows they capture today's behavior. Then apply the fix and run them again; they must still pass.

**Test Cases**:
1. **Real missing repository**: `repo: status(404), pulls: status(404)` gives `REPO_NOT_FOUND` with status 404. Also with `repo: delayed(20, status(404))`, so the metadata error still wins when pulls answers first.
2. **Rate limits**: pulls 403 and pulls 429 give `GITHUB_RATE_LIMITED` with that status.
3. **Other non-2xx**: pulls 401, 410, 422, 500 give `UPSTREAM_ERROR` with that status.
4. **Malformed body**: pulls `json([{ created_at: 42 }])` and pulls `() => new Response("<html>")` give `UPSTREAM_ERROR` with status 200.
5. **Network failure**: a `FetchFn` that throws `TypeError("fetch failed")` for the `/pulls` URL and delegates the rest to `fakeGitHub().fetch` gives `NETWORK_ERROR` with status `null`.
6. **Priority order with the new outcome**: `commits: status(403), pulls: status(404)` gives `GITHUB_RATE_LIMITED` 403 (commits still wins). `pulls: status(404), forks: status(500)` gives `UPSTREAM_ERROR` 500 from forks.
7. **Other empty-data cases together**: `commits: status(409), issues: status(410), readme: status(404), pulls: status(404)` gives `commits: []`, `issues: []`, `readme: null`, `pulls: []`.
8. **No secrets**: with `token: "secret-token"`, the pulls 403 error message and cause do not contain the token, and the 200 response body from test case 3 of the exploratory tests does not contain it either.

### Unit Tests

- Pulls 404 gives `pulls: []`, with the pell-like fixture and with `open_issues_count: 7`.
- `computeVitalSigns` on those snapshots gives the expected backlog, a valid status, and a `vitalSignsSchema`-valid result.
- Each preservation case above as an `it.each` table of `[name, overrides, code, status]`, the same shape as the typed-errors table in `src/server/github.test.ts`.

### Property-Based Tests

- **Non-404 pulls errors keep the old mapping**: `fc.integer({ min: 400, max: 599 }).filter((s) => s !== 404)` for the pulls status, all other endpoints healthy. Assert the rejection is a `GitHubError` whose code is `GITHUB_RATE_LIMITED` for 403 and 429 and `UPSTREAM_ERROR` otherwise, and whose status is the generated status.
- **404 always resolves**: for pulls 404 with a generated `open_issues_count` (`fc.nat({ max: 10_000 })`), the snapshot resolves with `pulls: []` and backlog `openIssues` equals `open_issues_count`.
- **Healthy pulls lists are unchanged**: generate 0 to `PULL_LIMIT` pull requests with `created_at` from `fc.date({ min: new Date("2008-01-01"), max: NOW })` as ISO strings, served with `json(list)`. Assert `snap.pulls` equals the list and `computeVitalSigns(...).backlog` equals `backlogFrom(snap.repo, list, NOW)`.

### Integration Tests

- POST /api/vitals through `createVitalsHandler` with the real GitHub client on the pell-like fake answers 200 with schema-valid VitalSigns (exploratory test case 3).
- POST /api/autopsy through `createUrlRouteHandler` and `createAutopsyService` with the real GitHub client on the pell-like fake and a stub AI answers 200 with a `reportSchema`-valid report (exploratory test case 4).
- Live check, run by hand after the automated checks: `npm run benchmark -- jaredreich/pell` prints a normal row (status, score, label, reason) instead of `error: UPSTREAM_ERROR`, with no `vitals: GitHub UPSTREAM_ERROR status=404` line. jaredreich/pell is already in `benchmark/repos.json`. This needs `GITHUB_TOKEN` or the 60-requests-an-hour anonymous limit.

### Verification Commands

1. `npx tsc --noEmit` (or `npm run typecheck`) passes.
2. `npx vitest run` (or `npm test`) passes, and the test count is higher than before the change, with no existing test removed or edited.
3. `npx next build` (or `npm run build`) succeeds.
4. `npm run benchmark -- jaredreich/pell` shows a normal row, as above.
