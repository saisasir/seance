# Design: Reliability, retry with backoff

## Files
| File | Change |
| --- | --- |
| `src/lib/backoff.ts` (new) | `backoffDelayMs`, `parseRetryAfterMs`, `retryWaitMs`. Pure: the random number and the clock are parameters. |
| `src/server/github.ts` | The `retried` flag became a counter with `MAX_RETRIES = 2`. `retryDelayMs` (default 300) is the first wait. |
| `src/server/registryHttp.ts` | New `send()` wraps the request in the retry loop. `getJson` calls `send()`. New option `retryDelayMs` (default 300). |
| `src/server/registryPost.ts` | The POST twin of `registryHttp.ts`, for OSV. Same retry rules, tested in `registryPost.retry.test.ts`. |
| `src/server/depsDev.ts`, `npmDownloads.ts` | Pass `retryDelayMs` through, so tests can set 0. |

## Correctness properties
- **P1** For any attempt, base, cap and random value, the wait is at most the cap, at most the un-jittered value, and at least half of it.
- **P2** At the same random value, a later attempt never waits less than an earlier one.
- **P3** `parseRetryAfterMs` never throws and never returns a negative or non-finite number, for any text.
- **P4** `retryWaitMs` never exceeds the cap, however long the server asks.

Example tests: the sequence 503, 503, good gives a result after 3 sends. A lasting 502 gives `UPSTREAM_ERROR` with status 502 after 3 sends. 401, 403, 404 and 429 at GitHub are sent once. At a registry, 400, 401, 403, 404 and 410 are sent once, and so are a timeout and a bad body. The second wait is double the first (fake timers). Retry-After of 120 seconds waits 2 seconds.

## Notes
- The GitHub client already kept its single time limit across tries. The registry client builds a new time limit for each try, which is why a timeout is final: otherwise one dead host could take 30 seconds.
- Existing tests that script a failure now see 3 sends instead of 1. They set `retryDelayMs: 0` so they stay fast.
