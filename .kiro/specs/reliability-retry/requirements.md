# Requirements: Reliability, retry with backoff

Before this change, the GitHub client retried a 5xx answer once, after a fixed wait, and the deps.dev and npm client never retried. A short outage or rate limit at a registry turned a section into "unavailable" when a second try would have worked.

This feature adds no accounts, no database and no background jobs. It does not change `/api/autopsy`, the status rules or the Revival Score.

## Requirement 1: Backoff rules (pure code)

1. THE `backoffDelayMs(attempt, options, random)` function in `src/lib/backoff.ts` SHALL return `base x 2^(attempt-1)`, cut to `capMs`, then reduced by jitter to between half of that and all of it.
2. WHEN `baseMs` or `capMs` is 0 or less, or `attempt` is below 1, THE function SHALL return 0, so tests can switch waiting off.
3. A random source outside [0, 1) SHALL count as the nearest end, so a bad source cannot give a negative or too long wait.
4. THE `parseRetryAfterMs(header, now)` function SHALL read a whole number of seconds or an HTTP date in the future. Anything else (empty, text, negative, a date in the past) SHALL give null, and it SHALL never throw.
5. THE `retryWaitMs` function SHALL use the longer of the backoff and the server's Retry-After, and never more than `capMs` (2 seconds in both clients).

## Requirement 2: GitHub client

1. A 500, 502, 503 or 504 answer SHALL be tried again up to 2 more times (3 sends at most), with a wait that doubles and honours Retry-After up to the cap.
2. A 401, 403, 404 or 429 answer SHALL NOT be retried. A GitHub rate limit does not clear in 2 seconds.
3. The one 10 second time limit of the request SHALL still cover every try, so a lasting outage ends quickly.
4. After the last try the typed `GitHubError` SHALL carry the status of the last answer, as before.

## Requirement 3: Registry client (deps.dev and npm)

1. A 429, 500, 502, 503 or 504 answer, or a network error that is not a timeout, SHALL be tried again up to 2 more times, with the same waits.
2. A timeout SHALL NOT be retried. Each try has the full limit, and three would stall a report.
3. A 404, any other 4xx, and a body that fails its Zod schema SHALL NOT be retried.
4. After the last try the typed `RegistryError` SHALL keep its code (`RATE_LIMITED`, `UPSTREAM_ERROR` or `NETWORK_ERROR`) and status.
5. A failure SHALL still never be cached.

## Requirement 4: OSV (the POST helper)
1. THE OSV batch query (`src/server/registryPost.ts`) SHALL follow Requirement 3 exactly: 429, 500, 502, 503, 504 and a dropped connection are tried again up to twice, a timeout, a 404, other 4xx and a bad body are not, and the same body is sent each time. A batch query only reads, so a retry is safe.

## Honesty and limits
- A retry never changes what is reported. A source that still fails after the last try is "unavailable", as before.
- The AI providers are not changed: their retry is about the content of an answer, not the connection.
- Each serverless instance waits for itself. There is no shared queue.
