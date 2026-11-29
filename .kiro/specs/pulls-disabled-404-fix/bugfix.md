# Bugfix Requirements Document

## Introduction

Séance cannot produce a report for any public GitHub repository that has pull requests turned off. GitHub answers the open pull requests request with 404 Not Found for such repositories, and Séance treats that 404 as a fatal upstream failure. The whole report fails with UPSTREAM_ERROR, and retrying never helps because the 404 is permanent.

Confirmed against the live GitHub API on 2026-11-29 with https://github.com/jaredreich/pell:

- Repository metadata returns 200 with `has_pull_requests=false`, `has_issues=false`, `open_issues_count=0`.
- Commits, issues, forks, and README requests return 200.
- `GET /repos/jaredreich/pell/pulls?state=open&sort=created&direction=asc&per_page=100` returns 404 `{"message":"Not Found"}`.
- `npm run benchmark -- jaredreich/pell` prints `vitals: GitHub UPSTREAM_ERROR status=404`, and the row shows `error: UPSTREAM_ERROR`.
- POST /api/vitals and POST /api/autopsy return 502 UPSTREAM_ERROR ("GitHub sent back a garbled message from beyond. Try again in a few minutes."), and the UI shows the UPSTREAM_ERROR screen.

Impact: developers cannot get an Autopsy Report for any repository with pull requests disabled, and the error message wrongly tells them to try again later.

The open pull requests request was added by the status-and-hardening feature. Other optional data already treats its "feature disabled or empty" answer as empty data: commits 409 (empty repository), issues 410 (issues disabled), and README 404 (no README). Pull requests need the same treatment.

**Bug condition C(X):** the repository metadata request succeeds (the repository exists) AND the open pull requests request returns 404.

Out of scope: the separate observation that zenazn/goji is labeled dead because its README says "superseded by". That is a classification question the user has not decided on and is not part of this bugfix.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the repository metadata request succeeds AND the open pull requests request returns 404 THEN the system fails the whole repository snapshot with UPSTREAM_ERROR (status 404) instead of producing a snapshot

1.2 WHEN POST /api/vitals is called for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system responds 502 UPSTREAM_ERROR with the message "GitHub sent back a garbled message from beyond. Try again in a few minutes."

1.3 WHEN POST /api/autopsy is called for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system responds 502 UPSTREAM_ERROR and no Autopsy Report is produced

1.4 WHEN the user requests a report for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system shows the UPSTREAM_ERROR screen, and retrying produces the same failure every time

1.5 WHEN the benchmark runs for a repository whose metadata request succeeds AND whose open pull requests request returns 404 (for example jaredreich/pell) THEN the system prints "vitals: GitHub UPSTREAM_ERROR status=404" and records the row as "error: UPSTREAM_ERROR"

### Expected Behavior (Correct)

2.1 WHEN the repository metadata request succeeds AND the open pull requests request returns 404 THEN the system SHALL treat the repository as having pull requests disabled and SHALL produce a snapshot with an empty list of open pull requests

2.2 WHEN vital signs are computed for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system SHALL report openPullRequests 0, daysSinceOldestOpenPullRequest null, and pullRequestLimitReached false, and SHALL compute openIssues as open_issues_count minus 0

2.3 WHEN vital signs are computed for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system SHALL compute the status and the Revival Score from the other signals, the same way it does for a repository with zero open pull requests

2.4 WHEN POST /api/vitals or POST /api/autopsy is called for a repository whose metadata request succeeds AND whose open pull requests request returns 404 THEN the system SHALL respond with a successful report instead of 502 UPSTREAM_ERROR

2.5 WHEN the benchmark runs for a repository whose metadata request succeeds AND whose open pull requests request returns 404 (for example jaredreich/pell) THEN the system SHALL produce a normal benchmark row with no vitals error

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the repository metadata request returns 404 THEN the system SHALL CONTINUE TO fail with REPO_NOT_FOUND, including when the open pull requests request also returns 404

3.2 WHEN more than one request fails THEN the system SHALL CONTINUE TO report the error from the first failed request in the fixed priority order: metadata, commits, issues, pulls, forks, README

3.3 WHEN the open pull requests request returns 403 or 429 for rate limiting THEN the system SHALL CONTINUE TO fail with GITHUB_RATE_LIMITED

3.4 WHEN the open pull requests request returns any other non-2xx status except 404 (for example 500) THEN the system SHALL CONTINUE TO fail with UPSTREAM_ERROR

3.5 WHEN the open pull requests request returns 200 with a body that does not match the expected shape THEN the system SHALL CONTINUE TO fail with UPSTREAM_ERROR

3.6 WHEN the open pull requests request fails at the network level or times out THEN the system SHALL CONTINUE TO fail with NETWORK_ERROR

3.7 WHEN the open pull requests request returns 200 with open pull requests THEN the system SHALL CONTINUE TO produce the same backlog numbers (openPullRequests, daysSinceOldestOpenPullRequest, pullRequestLimitReached, openIssues), status, and Revival Score as before

3.8 WHEN the commits request returns 409, the issues request returns 410, or the README request returns 404 THEN the system SHALL CONTINUE TO treat them as no commits, no issues, and no README respectively

3.9 WHEN GitHub redirects a request for a renamed repository THEN the system SHALL CONTINUE TO follow the redirect the same way as before, never send the token to any host other than api.github.com, and apply the same 10-second timeout to each request

3.10 WHEN any GitHub request fails THEN the system SHALL CONTINUE TO never log or return the GitHub token or any other secret
