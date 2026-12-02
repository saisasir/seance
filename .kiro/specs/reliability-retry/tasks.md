# Tasks: Reliability, retry with backoff

- [x] 1. `src/lib/backoff.ts` and `backoff.test.ts` with properties P1-P4. _Requirement 1_
- [x] 2. GitHub client: up to 2 retries, backoff, Retry-After. Tests updated in `github.retry.test.ts` and `github.community.test.ts`. _Requirement 2_
- [x] 3. Registry client: `send()` with retry, `retryDelayMs` passed through the deps.dev and npm clients, new `registryHttp.retry.test.ts`. _Requirement 3_
- [x] 4. Deliberate-bug checks: GitHub retries cut to 1 (caught), registry retries a 404 (caught), registry retries a timeout (caught), Retry-After cap removed (caught). Full run: 106 files, 1,964 tests pass; typecheck passes.
