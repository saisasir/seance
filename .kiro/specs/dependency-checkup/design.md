# Design: Dependency check-up
## Flow
```
/checkup page ── POST /api/checkup { manifest | githubUrl } ──> checkupHandler (limiter 3/min/IP + shared 12/min, 256 KB body, Zod)
  checkupService.scan(input, signal) -> async stream of events
    github URL? -> github.fetchRootFile x4 (fixed names only)            fail-soft
    parseManifest(text)                                                  pure, typed result
    emit start { total, skipped }
    chunks of 25 packages:
      per package, 6 at once:  deps.dev package, version(latest), version(installed), project (Scorecard), npm downloads
      OSV querybatch (<= 100 queries) -> vuln ids -> GET /v1/vulns/{id} (<= 30 per scan) for severity
      triage(facts) -> emit package { row }
    deep phase: rank by risk, <= 10 with a source repository, budget 130 GitHub calls
      vitals.getVitals(repoUrl) (cached) -> if dead and forks: community.getCommunity -> adopt-fork?
      triage(facts + deep) -> emit deep { name, row }
    emit done { counts, notDeepChecked, ... }
```
## Files
| File | Role |
| --- | --- |
| `src/lib/manifest/` | `types.ts`, `packageJson.ts`, `lockfile.ts`, `requirements.ts`, `pyproject.ts`, `index.ts` (`parseManifest`). Pure. |
| `src/lib/triage.ts` | `PackageFacts` to `{ class, recommendation, reasons, evidence }`. Pure. |
| `src/lib/checkup.ts` | Row and result types, `riskRank`, `countClasses`. Pure. |
| `src/lib/ndjson.ts` | Event schemas and `createLineSplitter`. Pure. |
| `src/lib/checkupShare.ts` | Hash encode and decode. Pure. |
| `src/lib/triageMd.ts` | `TRIAGE.md` text. Pure. |
| `src/lib/checkupCopy.ts` | UI text. |
| `src/server/registryPost.ts` | `postJson`, next to `getJson` (same limits). |
| `src/server/osv.ts` | OSV client. |
| `src/server/checkupService.ts` | Orchestration and the GitHub budget. |
| `src/server/checkupHandler.ts`, `src/app/api/checkup/route.ts` | Streaming route. |
| `src/server/github.ts` (edit) | `fetchRootFile(ref, name)`. |
| `src/server/registryHttp.ts` (edit) | `"osv.dev"` added to `RegistrySource`. |
| `src/lib/schemas.ts` (edit) | `relatedProjects` added to the deps.dev version schema. |
| `src/server/engine.ts`, `instances.ts` (edit) | Wiring. |
| `src/app/checkup/page.tsx`, `src/components/checkup/*` | UI. |
## Facts for the triage
`advisories` is a state per version: `none`, `found` (count, highest severity or null) or `unknown`. `deprecated` is `true`, `false` or `null`. The facts builder (server) fills these from `Fetched` values: a 404 from deps.dev is `registry: not-found`, a failure is `unavailable`. OSV `unknown` means the OSV request failed.
## Correctness properties
- **P1 (unknown is never healthy):** a result with class Unknown never has recommendation Keep, and a result whose registry, deprecation or checked-version advisories are unknown or failed is never Healthy or Finished-Stable.
- **P2 (advisories unknown is not none):** replacing `none` by `unknown` for the checked version never moves a result toward Healthy.
- **P3 (deprecated or archived is Critical):** whatever else is known.
- **P4 (more advisories never improve):** adding an advisory on the checked version never improves the class, ordered Healthy = Finished-Stable < Watch < Critical.
- **P5 (private is never looked up):** a private or local package is never in a network request, and its row is Unknown.
- **P6 (deterministic and total):** triage returns a class, reasons (at least one) and evidence for every input, and the same input gives the same output.
- **P7 (parsers are total):** no string makes a parser throw, and a result never exceeds 150 packages.
- **P8 (no prototype writes):** a package named `__proto__` gives a normal entry and leaves `Object.prototype` unchanged.
- **P9 (stream is lossless):** splitting the same lines into any chunks gives the same events.
- **P10 (share round trip):** decode(encode(list)) equals the list without its private entries.
- **P11 (links are built by code):** every link in TRIAGE.md is on an allowed host, and no raw link or HTML from a name or reason survives.
- **P12 (bounds):** at most 10 deep checks, OSV batches of at most 100, GitHub budget never exceeded.
## Deliberate-bug checks
See tasks.md.
