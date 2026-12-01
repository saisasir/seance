# Design: Ecosystem record

## Flow

```
Report page shows the certificate (unchanged /api/autopsy)
  -> EcosystemRecord component: POST /api/report/ecosystem { url }
     -> parts limiter (20/min/IP) -> Zod body (shared handler, 32 KB streamed cap)
     -> ecosystemService.getEcosystem(url)
        -> ecosystem cache (30 min, complete records only)
        -> vitals.getVitals(url)                      cached; canonical owner/repo
        -> depsDev.getProject(id)                     Scorecard          (fail-soft)
        -> depsDev.getProjectPackageVersions(id)      packages            (fail-soft)
        -> distinct packages (max 3), then per package, with at most 6 requests at once:
             depsDev.getPackage -> latest version, deprecation, dates
             depsDev.getVersion(latest) -> licenses, advisory IDs
             depsDev.getAdvisory x (<= 5 each, <= 8 total)
             npmDownloads (NPM only)
        -> buildEcosystemRecord(raw, now)             pure: facts, signals, levels
        -> ecosystemReportSchema.safeParse -> cache if complete -> JSON
```

## Files

| File | Role |
| --- | --- |
| `src/lib/schemas.ts` | Zod schemas for the deps.dev and npm responses. |
| `src/lib/concurrency.ts` | `mapWithLimit`: run async work with at most N in flight, keep the order. Pure. |
| `src/lib/ecosystem.ts` | Pure: `Fetched<T>`, `registryUrl`, `osvUrl`, `buildEcosystemRecord`, `ecosystemReportSchema`. |
| `src/server/depsDev.ts` | deps.dev client with typed `DepsDevError`, 6-hour cache of answers and 404s. |
| `src/server/npmDownloads.ts` | npm weekly downloads client with typed `NpmError`. |
| `src/server/ecosystemService.ts` | Orchestration, cache, partial-answer rule. |
| `src/server/engine.ts`, `instances.ts`, `src/app/api/report/ecosystem/route.ts` | Wiring. |
| `src/components/EcosystemRecord.tsx`, `reportParts.ts`, `DeathCertificate.tsx` | UI and loader. |
| `src/lib/evidence.ts`, `recoveryPlanService.ts` | Catalogue entries from a cached record (Requirement 5). |

## Fetched values

Each network answer becomes `Fetched<T>`: `{ status: "ok", value }`, `{ status: "not-found" }` or
`{ status: "unavailable" }`. The pure builder reads only these, so a 404, a failure and a success are three different
things in every rule, and nothing is guessed from an absence.

## Names and IDs

A package name from deps.dev is validated with `^[A-Za-z0-9@_][\w.@/~:+-]{0,213}$` before use. A version is validated with
`^[\w.+~:!-]{1,100}$`, an advisory ID with `^[A-Za-z0-9._:-]{1,100}$`. A value that fails is dropped and counted as
unknown. deps.dev paths encode the whole name with `encodeURIComponent` (as its documentation shows); the npm path keeps
the `/` of a scoped name and encodes each segment.

Registry links by system: NPM `npmjs.com/package/{name}`, PYPI `pypi.org/project/{name}/`, CARGO `crates.io/crates/{name}`,
NUGET `nuget.org/packages/{name}`, RUBYGEMS `rubygems.org/gems/{name}`, GO `pkg.go.dev/{name}`, MAVEN none (null).

## Signals

Fixed rules in `buildEcosystemRecord`, in the order of Requirement 3. The thresholds are named constants:
`STALE_CONCERN_DAYS = 730`, `STALE_NOTE_DAYS = 365`, `WIDE_USE_DOWNLOADS = 100_000`, `LOW_SCORECARD = 4`.

## Correctness properties

- **P1 (unknown is not zero):** an advisory count is `null` unless the version request answered, and a package whose
  version request failed never has level `none-found` from advisories.
- **P2 (deprecated is a concern):** a package whose latest version is deprecated always has level `concerns`.
- **P3 (more advisories never improve the level):** adding an advisory to a package never changes its level from
  `concerns` to anything else, and never removes a signal.
- **P4 (unknown never reads as fine):** with no answered source for a package, its level is `unknown`.
- **P5 (links are built by code):** every URL in a record matches the registry or osv.dev patterns and uses validated
  names and IDs.
- **P6 (bounds):** at most 3 packages, 5 advisories per package, 8 in total; text is capped at 200 characters.
- **P7 (deterministic):** the same raw input gives the same record.
- **P8 (partial is flagged):** `complete` is false if and only if some request is `unavailable`.
- **P9 (concurrency):** `mapWithLimit` never runs more than N at once, keeps the input order, and returns every result.
- **P10 (no leaks):** logs hold the source, the code and the HTTP status only.

## Deliberate-bug checks

Planned, one at a time after the tests exist:

1. Treat `unavailable` as zero advisories. P1 must fail.
2. Ignore `isDeprecated`. P2 must fail.
3. Let `none-found` win over a concern. P3 must fail.
4. Cache a partial record. The service test must fail.
5. Raise the in-flight limit. P9 must fail.

## As built: differences from the text above

Written after the code, the reviews and the mutation checks. Where this section and an earlier one disagree, this one is right.

1. **One error class.** `RegistryError(source, code, status)` in `registryHttp.ts` replaces `DepsDevError` and `NpmError`. Codes: `RATE_LIMITED`, `UPSTREAM_ERROR`, `NETWORK_ERROR`, `INVALID_INPUT`. The service catches only this class and rethrows anything else.
2. **`Fetched<T>`** is `ok | not-found | unavailable`, so a 404, a failure and an answer are never mixed up.
3. **Scorecard signals are record-level** (`scorecardSignals`), not per package.
4. **`none-found` needs both** the package request and the version request to be `ok`. This is stricter than the text of Requirement 3.2.
5. **Level words.** The page says "No concerns found", "Concerns found" or "Unknown". It never says "safe".
6. **Client methods** take `(owner, repo)` for the project requests, not a prepared ID.
7. **Name checks.** A version and an advisory ID must start with a letter or digit, so neither can be `.` or `..`, which a URL path would resolve away. A package name must have no empty, `.` or `..` segment.
8. **Advisory count.** Every advisory deps.dev lists counts, including one whose ID cannot be used for a link. Only usable IDs are shown and linked. An empty ID is ignored.
9. **Answer size.** An answer is read as a stream and refused once it passes 4 MB counted in bytes. A declared size over the cap is refused before reading.
10. **Registry links.** Links go to the registry pages listed under "Registry links by system" and to osv.dev. The `security-reviewer` agent's rule lists the same hosts.
11. **Empty list.** When deps.dev answers with no usable package, the page and the evidence say so. They do not say deps.dev failed to answer.
13. **Which packages are listed.** deps.dev's own order put copies and Go case variants first for lodash/lodash and psf/requests, found by reading its real answers. `rankPackages` lists a package named exactly like the repository first, then one whose last path segment is the repository name, then the rest, each group by registry (npm, PyPI, Cargo, RubyGems, NuGet, Maven, Go). Go paths that differ only in letter case count as one package. The page says that deps.dev also maps copies.
12. **Request budget.** One uncached record makes at most 19 registry requests: 2 for the project, up to 3 packages with up to 3 requests each, and at most 8 advisories. At most 6 run at once.

### Known limits, left for final hardening

- The rate limit keys on the first `x-forwarded-for` entry, which a caller can set. This affects every route, not only this one.
- There is no overall deadline for one record. Each request has its own 10 second timeout, and the stages run one after another.
- The limiter map is pruned only past 10,000 keys (shared code, all routes).