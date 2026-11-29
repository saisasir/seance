# Requirements: Séance core engine

## Introduction

The core engine turns a public GitHub repository URL into a validated `VitalSigns` object that describes how dead the project is. This feature covers the data layer, a JSON API route (`POST /api/vitals`), and a minimal home page. It has no report UI and no AI calls.

## Glossary

- **Engine**: the server-side code that parses, fetches, computes, caches, and rate-limits.
- **VitalSigns**: the validated JSON object returned on success.
- **Snapshot**: the raw GitHub data fetched for one repository.
- **Revival Score**: an integer 0-100 with a label, computed from VitalSigns by a fixed formula.
- **Coroner message**: a user-facing error message in the voice defined in `.kiro/steering/voice.md`.

## Requirement 1: URL parsing

**User story:** As a developer, I want to paste a GitHub URL in the forms I usually copy, so that I don't have to clean it up first.

### Acceptance criteria

1. WHEN the input is `https://github.com/{owner}/{repo}` THE Engine SHALL return `{ owner, repo }`.
2. WHEN the input has a trailing slash, a `.git` suffix on the repo, a `www.` host prefix, or extra path segments after the repo (for example `/tree/main`), THE Engine SHALL return the same `{ owner, repo }` as the plain form.
3. WHEN the input has leading or trailing whitespace THE Engine SHALL ignore it.
4. THE Engine SHALL match the host case-insensitively and SHALL preserve the case of owner and repo.
5. IF the scheme is not `https` or the host is not `github.com` or `www.github.com` THEN THE Engine SHALL reject the input with reason `NOT_GITHUB`.
6. IF the owner or repo segment is missing THEN THE Engine SHALL reject the input with reason `MISSING_PARTS`.
7. IF the input contains characters outside the allowed URL set, is longer than 2048 characters, or has an owner or repo that breaks GitHub naming rules, THEN THE Engine SHALL reject the input with reason `UNSAFE_CHARACTERS`.
8. THE Engine SHALL treat an owner as valid only if it is 1-39 characters of letters, digits, or hyphens and does not start or end with a hyphen.
9. THE Engine SHALL treat a repo as valid only if it is 1-100 characters of letters, digits, `.`, `_`, or `-`, is not `.` or `..`, and does not end in `.git`.

## Requirement 2: GitHub fetching

**User story:** As a developer, I want Séance to gather the repo's public history, so that the report is based on real data.

### Acceptance criteria

1. THE Engine SHALL make all GitHub calls on the server only.
2. WHERE `GITHUB_TOKEN` is set THE Engine SHALL send it as a bearer token. THE Engine SHALL never log or return the token.
3. WHEN fetching a repo THE Engine SHALL request these in parallel:
   - repo metadata: stars, forks, open issues, archived, license, default branch, `created_at`, `pushed_at`;
   - the last 100 commits on the default branch;
   - the 30 most recently created issues in any state, excluding pull requests, with comment counts;
   - up to 100 open pull requests, oldest first (added by status-and-hardening);
   - the 5 most recently pushed forks;
   - the README text, truncated to 6000 characters.
4. THE Engine SHALL validate every GitHub response with Zod before use.
5. IF the repo metadata request returns 404 THEN THE Engine SHALL fail with code `REPO_NOT_FOUND`.
6. IF any request returns 403 or 429 THEN THE Engine SHALL fail with code `GITHUB_RATE_LIMITED`.
7. IF any request fails at the network level or times out after 10 seconds THEN THE Engine SHALL fail with code `NETWORK_ERROR`.
8. IF any response has another non-success status or fails validation THEN THE Engine SHALL fail with code `UPSTREAM_ERROR`.
9. WHEN the README request returns 404 THE Engine SHALL record the README as missing and SHALL NOT fail.
10. WHEN the commits request returns 409 (empty repository) THE Engine SHALL record zero commits and SHALL NOT fail.
11. WHEN the issues request returns 410 (issues disabled) THE Engine SHALL record zero issues and SHALL NOT fail.
12. WHEN more than one request fails THE Engine SHALL report the metadata failure first, then the first failure in this order: commits, issues, pull requests, forks, README.
13. THE Engine SHALL follow GitHub's redirects for renamed repositories itself, only to the API host. See status-and-hardening Requirement 2.4.
14. WHEN the pull requests request returns 404 (pull requests disabled) THE Engine SHALL record zero open pull requests and SHALL NOT fail.

## Requirement 3: Vital signs

**User story:** As a developer, I want objective measures of the project's health, so that I can judge it without trusting an AI.

### Acceptance criteria

1. THE Engine SHALL compute vital signs in pure code, with no network calls and no AI, from a Snapshot and a given current time.
2. THE Engine SHALL set `lastRealCommitDate` to the latest commit date by a human in the sample, or `null` if there is none. Bot commits are ignored (status-and-hardening Requirement 2.1). This replaces `lastCommitDate`.
3. THE Engine SHALL set `daysSinceLastRealCommit` to the whole number of days between `lastRealCommitDate` and now, never below 0, or `null` if there is none. This replaces `daysSinceLastCommit`.
4. THE Engine SHALL set `commitsPerYear` to exactly 5 entries, one per UTC calendar year from 4 years before the current year through the current year, in ascending order, including years with zero commits. Only human commits count.
5. THE Engine SHALL set `percentUnansweredIssues` to the percentage of sampled issues with 0 comments, or `null` if no issues were sampled.
6. THE Engine SHALL set `archived` from the repo metadata and `hasLicense` to true when GitHub reports any license.
7. THE Engine SHALL set `activeForkCount` to the number of sampled forks pushed within the last 365 days.
8. THE Engine SHALL report the commit and issue sample sizes, and whether the commit sample hit its 100-commit limit, so the report never presents a sample as a full history.

## Requirement 4: Revival Score

**User story:** As a developer, I want a single score with a plain label, so that I can decide quickly.

### Acceptance criteria

1. THE Engine SHALL compute the Revival Score as the sum of:
   - Recency (max 25): `daysSinceLastRealCommit` <= 180 gives 25, <= 365 gives 19, <= 730 gives 13, <= 1460 gives 6, otherwise 0. `null` gives 0. (Was max 40 before status-and-hardening.)
   - Issue responsiveness (max 20): `round((100 - percentUnansweredIssues) * 0.2)`, or 10 if `null`.
   - Active forks (max 15): `min(activeForkCount, 3) * 5`.
   - License (max 10): 10 if `hasLicense`, otherwise 0.
   - No backlog (max 15): open issues plus open pull requests of 0 gives 15, 1-3 gives 10, 4-10 gives 5, more gives 0. (Added by status-and-hardening.)
   - Not archived (max 15): 15 if not archived, otherwise 0.
2. THE Engine SHALL return the score as an integer from 0 to 100, with the points from each part.
3. THE Engine SHALL label scores 70-100 "Easy to revive", 40-69 "Hard but possible", and 0-39 "Let it rest", except that a repository with status complete is labeled "Complete, resting peacefully" (status-and-hardening Requirement 1.3).

## Requirement 5: Caching

**User story:** As a developer, I want repeat lookups to be fast, so that sharing a report doesn't wait on GitHub again.

### Acceptance criteria

1. WHEN a repo's VitalSigns were computed successfully less than 10 minutes ago THE Engine SHALL return the cached result without calling GitHub.
2. THE Engine SHALL key the cache by owner and repo, ignoring case.
3. THE Engine SHALL NOT cache failures.
4. THE Engine SHALL hold at most 500 entries and evict the oldest first.

## Requirement 6: Rate limiting

**User story:** As the operator, I want to limit abuse, so that one client can't exhaust the GitHub quota.

### Acceptance criteria

1. THE Engine SHALL allow at most 10 requests per rolling 60 seconds per client IP on `POST /api/vitals`.
2. IF a client exceeds the limit THEN THE Engine SHALL respond with status 429, code `RATE_LIMITED`, and a `Retry-After` header in seconds.
3. THE Engine SHALL count requests that are later rejected for other reasons.

## Requirement 7: API route

**User story:** As the future report page, I want one JSON endpoint, so that the UI stays thin.

### Acceptance criteria

1. WHEN `POST /api/vitals` receives `{ "url": string }` with a valid GitHub URL THE Engine SHALL respond with status 200 and the VitalSigns JSON.
2. IF the body is not JSON or does not match `{ url: string }` THEN THE Engine SHALL respond with status 400 and code `INVALID_REQUEST`.
3. WHEN any request fails THE Engine SHALL respond with `{ "error": { "code", "message" } }`, where `message` is a coroner message that says what happened and what to do next.
4. THE Engine SHALL use these statuses: `INVALID_REQUEST` 400, `INVALID_URL` 400, `REPO_NOT_FOUND` 404, `RATE_LIMITED` 429, `NETWORK_ERROR` 502, `UPSTREAM_ERROR` 502, `GITHUB_RATE_LIMITED` 503, `AI_FAILED` 502, `DAILY_LIMIT` 503, `INTERNAL_ERROR` 500.
5. THE Engine SHALL NOT include stack traces, tokens, or upstream response bodies in any response.

## Requirement 8: Home page

1. THE app SHALL serve a minimal static home page at `/` that names the product and points to the API.

## Honesty

1. WHERE a value is unknown THE Engine SHALL return `null`. It SHALL NOT substitute a guess. For example, `lastRealCommitDate` does not fall back to `pushed_at`.
