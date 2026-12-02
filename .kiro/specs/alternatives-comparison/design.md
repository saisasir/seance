# Design: Living alternatives comparison
## Flow
```
Modern alternatives card (opened) -> button "Compare them"
  -> AlternativesCompare: POST /api/report/alternatives { url }
     -> parts limiter (20/min/IP) -> Zod body (shared handler)
     -> alternativesService.getAlternatives(url)
        -> reportCache.get(repoKey)             read only; missing -> { state: "not-ready" }
        -> verified alternatives (max 3) -> slug from the verified URL
        -> github.fetchAlternative(ref) x <=3   repo + latest release, fail-soft
        -> buildAlternativesCompare(original, raws, now)   pure
        -> alternativesReportSchema.safeParse -> cache if complete -> JSON
```
## Files
| File | Role |
| --- | --- |
| `src/lib/schemas.ts` | `gitHubAlternativeRepoSchema`, `gitHubAlternativeReleaseSchema`. |
| `src/lib/alternativesCompare.ts` | Pure: rules, rows, report schema, "x months ago". |
| `src/server/github.ts` | `fetchAlternative(ref)`: two requests, fail-soft. |
| `src/server/alternativesService.ts` | Reads the cache, calls the client, builds and caches the answer. |
| `src/server/engine.ts`, `instances.ts`, `src/app/api/report/alternatives/route.ts` | Wiring. |
| `src/components/AlternativesCompare.tsx`, `reportParts.ts`, `DeathCertificate.tsx`, `copy.ts` | UI and loader. |

## Values
Raw input per alternative: `repo` (validated GitHub repository, or null when unavailable) and `release`
(`ok` with a value, `none` for a 404, or `unavailable`). The builder reads only these, so a missing release, a failed
release request and a failed repository request stay three different things.
Constants: `RECENT_PUSH_DAYS = 180`, `RELEASE_RECENT_DAYS = 365`, `STALE_PUSH_DAYS = 365`, `SIMILAR_ACTIVITY_DAYS = 30`.
Months ago: whole days divided by 30.44, rounded down. Under 1 shows "less than a month ago"; 24 or more shows years.

## Correctness properties
- **P1 (no invented values):** every value in a row (numbers, dates, names, tag) appears in the input, or is "unknown".
- **P2 (unknown stays unknown):** a null push date gives no activity rule, no comparison and "unknown"; a failed release
  request never gives "no release found".
- **P3 (rules need data):** every rule in either list has its data present in the input (checked by rule ID).
- **P4 (archived never suits for activity):** an archived alternative has none of the activity rules in `suits`.
- **P5 (no overlap):** no rule ID appears in both lists, and no list repeats a rule.
- **P6 (bounds):** at most 3 rows; text capped; `omitted` counts the rest.
- **P7 (deterministic):** same input and time give the same output.
- **P8 (links by code):** every URL is `https://github.com/{owner}/{repo}` built from the validated slug.
- **P9 (unavailable is honest):** an alternative with no repository data is an `unavailable` row with a next step and no
  facts.

## Deliberate-bug checks
Planned, one at a time after the tests exist:
1. Let an archived alternative keep the "pushed recently" rule. P4 must fail.
2. Treat a failed release request as "no release found". P2 must fail.
3. Default an unknown push date to "similar" activity. P2 must fail.
4. Put a rule in both lists. P5 must fail.
5. Cache an answer with an unavailable row. The service test must fail.
6. Make a third GitHub request per alternative. The client test must fail.
