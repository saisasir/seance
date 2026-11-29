# Design: Séance core engine

## Overview

One request flows through these steps:

```
POST /api/vitals
  -> rate limit by IP            (src/lib/rateLimit.ts, instance in src/server)
  -> validate body with Zod      (src/server/vitalsHandler.ts)
  -> parse URL                   (src/lib/repoUrl.ts)
  -> cache lookup                (src/lib/ttlCache.ts, instance in src/server)
  -> fetch Snapshot in parallel  (src/server/github.ts)
  -> compute VitalSigns + score  (src/lib/vitals.ts, src/lib/score.ts)
  -> JSON response or typed error with coroner message (src/lib/errors.ts)
```

Code in `src/lib` is pure: no network, no env, no global clock. Time is passed in as `now`. Code in `src/server` imports `server-only`, so a client bundle that imports it fails at build time.

## Modules

| File | Responsibility |
| --- | --- |
| `src/lib/result.ts` | `Result<T, E>` type with `ok` and `err` helpers. |
| `src/lib/repoUrl.ts` | `parseRepoUrl`, `formatRepoUrl`, owner and repo name validators. |
| `src/lib/errors.ts` | `ErrorCode`, HTTP status map, coroner messages, `EngineError`. |
| `src/lib/schemas.ts` | Zod schemas for GitHub responses, request body, and `VitalSigns`. |
| `src/lib/vitals.ts` | `computeVitalSigns(snapshot, now)`, `commitsPerYear`. |
| `src/lib/score.ts` | `revivalScore(inputs)`, `labelFor(score)`. |
| `src/lib/ttlCache.ts` | `TtlCache` with injected clock and max size. |
| `src/lib/rateLimit.ts` | `SlidingWindowRateLimiter` with injected clock. |
| `src/server/env.ts` | Reads and validates env vars with Zod. |
| `src/server/github.ts` | `createGitHubClient({ fetch, token })` and `fetchSnapshot`. |
| `src/server/vitalsService.ts` | Parse, cache, fetch, compute. Returns `Result<VitalSigns, EngineError>`. |
| `src/server/vitalsHandler.ts` | Turns a `Request` into a `Response`. Dependencies are injected so tests can mock them. |
| `src/app/api/vitals/route.ts` | Thin `POST` export that wires the real dependencies. |

## URL parsing

1. Trim. Reject if longer than 2048 characters.
2. Reject (`UNSAFE_CHARACTERS`) if any character is outside `A-Z a-z 0-9 - . _ ~ / : ? # = & +`. This blocks whitespace, `%`, `\`, `@`, quotes, and angle brackets before any further parsing.
3. Match `^https://(www\.)?github\.com(/.*)?$`, case-insensitive on scheme and host. Otherwise `NOT_GITHUB`. Because the host must be followed by `/` or the end of the string, `github.com.evil.com` and `github.com:443` fail.
4. Drop the query and fragment, split the path on `/`, and drop empty segments. Fewer than 2 segments gives `MISSING_PARTS`.
5. Strip one `.git` suffix from the repo. Validate the owner and repo against the naming rules in Requirement 1. Failure gives `UNSAFE_CHARACTERS`.

`formatRepoUrl(owner, repo)` returns `https://github.com/{owner}/{repo}`.

Only `https` is accepted, as the requirement states. URLs without a scheme or with `http` are rejected as `NOT_GITHUB`.

## GitHub requests

All requests go to `https://api.github.com`. Headers: `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `User-Agent: seance`, and `Authorization: Bearer <token>` when a token is set. Each request has a 10-second `AbortSignal.timeout`, shared across its redirects. Redirects (301, 302, 303, 307, 308) are followed by hand with `redirect: "manual"`, at most 3 hops, and only to `https://api.github.com`; anything else is `UPSTREAM_ERROR`. Renamed and transferred repositories answer 301 to `/repositories/{id}`. (Added by status-and-hardening.)

| Data | Endpoint | Notes |
| --- | --- | --- |
| Metadata | `GET /repos/{o}/{r}` | 404 gives `REPO_NOT_FOUND`. |
| Commits | `GET /repos/{o}/{r}/commits?per_page=100` | Default branch. 409 means empty repo, so the result is `[]`. |
| Issues | `GET /repos/{o}/{r}/issues?state=all&sort=created&direction=desc&per_page=100` | Drop items with `pull_request`, keep the first 30. 410 means issues are disabled, so the result is `[]`. Only one page is fetched, so a repo with many PRs can yield fewer than 30 issues. `samples.issues` reports the real count. |
| Open pull requests | `GET /repos/{o}/{r}/pulls?state=open&sort=created&direction=asc&per_page=100` | Oldest first, so the oldest open PR is always in the page. 100 results means the count is a lower bound. (Added by status-and-hardening.) 404 means pull requests are disabled, so the result is `[]`. |
| Forks | `GET /repos/{o}/{r}/forks?sort=newest&per_page=100` | GitHub can't sort forks by push date, so the engine sorts these 100 by `pushed_at` and keeps 5. For repos with more than 100 forks this is the 5 most recently pushed among the 100 newest. |
| README | `GET /repos/{o}/{r}/readme` with `Accept: application/vnd.github.raw+json` | Raw text. 404 means no README, so the result is `null`. Truncated to 6000 characters. |

The six requests run with `Promise.allSettled`. Errors are chosen in a fixed priority order (Requirement 2.12), so the result doesn't depend on which request finished first.

Status mapping, applied per request after the endpoint-specific cases above: 403 and 429 give `GITHUB_RATE_LIMITED`. Any other non-2xx gives `UPSTREAM_ERROR`. A thrown `fetch` or timeout gives `NETWORK_ERROR`. A Zod failure gives `UPSTREAM_ERROR`. Each failure throws a `GitHubError` with a code and the HTTP status. The response body is never copied into the error.

## Data model

```ts
type VitalSigns = {
  owner: string;
  repo: string;
  url: string;                       // formatted canonical URL
  fetchedAt: string;                 // ISO time the snapshot was computed
  metadata: {
    stars: number;
    forks: number;
    openIssuesAndPullRequests: number; // GitHub's open_issues_count includes open PRs
    defaultBranch: string;
    createdAt: string;
    pushedAt: string | null;
    license: { spdxId: string | null; name: string } | null;
    description: string | null;      // added by the ai-autopsy spec
  };
  recentIssueTitles: string[];       // first 15 sampled issues; added by the ai-autopsy spec
  activeForks: { fullName: string; url: string; pushedAt: string }[]; // at most 5; added by the seance-ui spec
  renamedFrom: string | null;        // requested owner/repo when GitHub redirected it; added by status-and-hardening
  forkOf: { parent: Link; source: Link } | null; // added by status-and-hardening
  lastRealCommitDate: string | null; // human commits only; replaces lastCommitDate
  daysSinceLastRealCommit: number | null; // replaces daysSinceLastCommit
  commitsPerYear: { year: number; commits: number }[]; // exactly 5, ascending
  percentUnansweredIssues: number | null;              // 0-100, unrounded
  archived: boolean;
  hasLicense: boolean;
  activeForkCount: number;                             // 0-5
  backlog: { openIssues: number; openPullRequests: number; pullRequestLimitReached: boolean; daysSinceOldestOpenPullRequest: number | null };
  readmeSignal: "deprecated" | "moved" | "seeking-maintainer" | "none";
  // signal-depth: lastReleaseDate, daysSinceLastRelease, lastMergedPullRequestDate, daysSinceLastMergedPullRequest,
  // ciStatus, distinctContributors12m, commitTrend, issueCloseRate, activitySource, daysSinceLastActivity,
  // unavailableSignals, statusEvidence, evidenceStrength, evidenceNote, samples.closedPullRequests.
  // The fetch is now 9 requests: the 6 below plus latest release, closed pull requests, and CI runs (fail-soft).
  movedTo: Link | null;
  status: "alive" | "complete" | "dead";
  statusReasons: string[];                             // 1-8 sentences
  samples: {
    commits: number;               // commits in the sample, 0-100, bots included
    commitLimitReached: boolean;   // true when 100 were returned, so older years may be undercounted
    botCommits: number;            // bot commits in the sample, ignored for dates and commitsPerYear
    issues: number;                // issues in the sample, 0-30
    forks: number;                 // forks in the sample, 0-5
  };
  readme: { text: string; truncated: boolean } | null;
  revival: {
    score: number;                 // integer 0-100
    label: "Easy to revive" | "Hard but possible" | "Let it rest" | "Complete, resting peacefully";
    breakdown: { recency: number; issues: number; forks: number; license: number; noBacklog: number; notArchived: number };
  };
};
```

The service validates the final object against the `VitalSigns` Zod schema before returning it.

Commit date is `commit.committer.date`, falling back to `commit.author.date`. Commits with neither are skipped. "Days since" is `floor((now - last) / 86_400_000)`, clamped to 0 for future dates. A fork is active when `now - pushed_at <= 365 days`. Forks with a null `pushed_at` are not active.

## Revival Score

`revivalScore(inputs, status?)` takes `{ daysSinceLastRealCommit, percentUnansweredIssues, activeForkCount, hasLicense, archived, backlog }` and applies the formula in Requirement 4 exactly: recency max 25 (25/19/13/6/0 at 180/365/730/1460 days), issue responsiveness max 20, active forks max 15, license max 10, no backlog max 15 (0 gives 15, 1-3 gives 10, 4-10 gives 5, more gives 0), not archived max 15. `backlog` is GitHub's `open_issues_count`, which counts open issues and open pull requests. The score is the sum of the breakdown. To keep the function total, it clamps `percentUnansweredIssues` to 0-100, clamps a negative `daysSinceLastRealCommit` to 0, and floors and clamps `activeForkCount` and `backlog` to at least 0. A `null` `daysSinceLastRealCommit` gives 0 recency points.

`labelFor(score)`: 70 or more gives "Easy to revive", 40 or more gives "Hard but possible", anything lower gives "Let it rest". `revivalLabel(score, status)` returns "Complete, resting peacefully" for status complete, and `labelFor(score)` otherwise.

## Cache and rate limiter

- `TtlCache<V>`: a `Map` from key to `{ value, expiresAt }`. TTL 600,000 ms, max 500 entries. When full, the oldest entry is evicted (by `Map` insertion order). Expired entries are deleted on read. The key is `owner/repo` in lowercase.
- `SlidingWindowRateLimiter`: a `Map` from IP to a list of timestamps. `check(ip)` drops timestamps older than 60 s, then allows and records the request if fewer than 10 remain. Otherwise it returns `retryAfterSeconds` (until the oldest timestamp expires, at least 1). Idle IPs are pruned when the map passes 10,000 keys.
- The client IP is the first entry of `x-forwarded-for`, then `x-real-ip`, then `"unknown"`. These headers can be spoofed unless a trusted proxy sets them. Vercel sets them.
- Both live in module memory, so each server instance has its own copy. That fits the no-database scope.

## Error handling

| Code | Status | Message |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | That request arrived in pieces. Send JSON with a "url" field and try again. |
| `INVALID_URL` (`NOT_GITHUB`) | 400 | We only perform autopsies on GitHub. Paste a link like https://github.com/owner/repo. |
| `INVALID_URL` (`MISSING_PARTS`) | 400 | That address is missing an owner or a repo. Use https://github.com/owner/repo. |
| `INVALID_URL` (`UNSAFE_CHARACTERS`) | 400 | That URL has characters we won't touch. Paste a plain github.com repository link. |
| `REPO_NOT_FOUND` | 404 | No body found at that address. Check the URL and try again. |
| `RATE_LIMITED` | 429 | The spirits are overwhelmed. Wait a minute and ring again. |
| `GITHUB_RATE_LIMITED` | 503 | GitHub's records office has shut its doors for now. Wait a few minutes and try again. |
| `NETWORK_ERROR` | 502 | The line to GitHub's graveyard went dead. Try again in a moment. |
| `UPSTREAM_ERROR` | 502 | GitHub sent back a garbled message from beyond. Try again in a few minutes. |
| `AI_FAILED` | 502 | The coroner's notes came back unreadable. Try again in a minute. |
| `DAILY_LIMIT` | 503 | The coroner has gone home for the night. Come back tomorrow. |
| `INTERNAL_ERROR` | 500 | Something went wrong in the morgue. Try again, and report it if it keeps happening. |

Response shape: `{ "error": { "code": "...", "message": "..." } }`.

The handler catches only `EngineError` and `GitHubError` by type. An unexpected error is logged with its name only, and the handler returns `INTERNAL_ERROR`. It never logs request headers or env values.

## Correctness properties

Each property is tested with fast-check in `src/lib/*.property.test.ts`.

- **P1:** For any valid score inputs, `revivalScore(i).score` is an integer with 0 <= score <= 100.
- **P2:** For any inputs with non-null `daysSinceLastRealCommit = d`, and any `d2` with 0 <= `d2` <= `d`, the score with `d2` is greater than or equal to the score with `d`.
- **P3:** `score({ ...i, archived: true }) <= score(i)`.
- **P4:** `score({ ...i, activeForkCount: i.activeForkCount + 1 }) >= score(i)`.
- **P5:** `score({ ...i, hasLicense: false }) <= score(i)`.
- **P6:** `label` is "Easy to revive" when the score is 70 or more, "Hard but possible" when it is 40-69, and "Let it rest" otherwise, except status complete, which is always "Complete, resting peacefully". The score also equals the sum of its breakdown, and a bigger backlog never raises it.
- **P7:** For any valid owner and repo, `parseRepoUrl(formatRepoUrl(o, r))` returns `{ owner: o, repo: r }`. The same holds after adding any mix of `www.`, a `.git` suffix, a trailing slash, and an extra path.
- **P8:** For any list of commit dates and any `now`, `commitsPerYear` has exactly 5 entries, all integers >= 0, for consecutive years ending at the UTC year of `now`.

## Testing strategy

- **Unit tests:** URL examples from Requirement 1, score examples, vital signs edge cases, GitHub status mapping, cache expiry and eviction, rate limiter window, and handler responses.
- **Property tests:** P1-P8, using fast-check's default 100 runs.
- **No real network:** the GitHub client takes a `fetch` function, and tests pass a fake. `vitest.setup.ts` replaces `globalThis.fetch` with a function that throws, so an accidental real call fails the test.
- `server-only` is aliased to an empty module in Vitest so server modules can be imported in tests.

## Dependency constraints (Node 20.9)

- Vitest 4.1 (5.x needs Node 22.12+; 3.x has known critical advisories).
- Vite 6 (Vite 7 needs Node 20.19+).
- TypeScript 5.9 (TypeScript 7 is the native port; Next.js support is unverified).
- Tailwind CSS pinned to exactly 4.3.3. From 4.3.4, `@tailwindcss/node` uses ESM-only `magic-string` 1.x through `require()`, which fails on Node below 20.19.
- Upgrading Node to 22 LTS or later lifts all of these.
