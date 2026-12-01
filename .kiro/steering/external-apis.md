---
inclusion: fileMatch
fileMatchPattern: "src/server/**"
---

# Séance: External API calls

Every call to GitHub, deps.dev, OSV, npm or an AI provider follows these rules.

- **Fixed hosts only.** Never fetch a URL taken from user input or an API response. Build the URL from a fixed base and values encoded with `encodeURIComponent`.
- **Injectable fetch.** Clients take a `FetchFn`, so tests use fakes and never reach the network.
- **Timeout.** Every request has an `AbortSignal.timeout` (10 seconds unless there is a reason).
- **Validate.** Parse every body with a Zod schema from `src/lib/schemas.ts`. A bad body is a typed error, never a crash.
- **Typed errors.** Each client throws its own error class with a code. Services catch only that class and rethrow anything else.
- **Fail soft.** An optional source that fails gives null and one safe log line. Its data shows as "unknown" or "unavailable".
- **Safe logs.** Log the source, code and HTTP status only. Never a token, header, request body or response body.
- **Budget.** GitHub calls are expensive (5,000 an hour with a token, 60 without). Cap them per request and say in the UI when a cap was reached.
- **Cache.** Use `TtlCache` with a bounded size. Never cache a partial or failed answer as if it were complete.
