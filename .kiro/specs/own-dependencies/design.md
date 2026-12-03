# Design: Own dependencies

## Flow
```
POST /api/report/dependencies { url }
  -> partsLimiter (20/min/IP), Zod body (shared route handler)
  -> ownDependenciesService.getDependencies(url)
     -> cache hit? return
     -> github.fetchRootFile x4 (package.json, package-lock.json, requirements.txt, pyproject.toml)
     -> parseManifestFiles(files, { includeDev: false })
     -> first 25 runtime packages; public ones only are looked up
        -> depsDev.getPackage(system, name) per package, 6 at a time   (latest = default version)
        -> osv.queryBatch once, for exact installed versions           (advisories)
     -> buildOwnDependencies(input, now)                                (pure)
     -> ownDependenciesReportSchema.safeParse -> cache if complete -> JSON
```

## Files
| File | Role |
| --- | --- |
| `src/lib/ownDependencies.ts` | Pure. Schema, row rules, recommendation sentences, counts. |
| `src/server/ownDependenciesService.ts` | Fetches the four root files, the registry and OSV answers. Fail soft. |
| `src/server/engine.ts`, `instances.ts` | Wiring and the route handler. |
| `src/app/api/report/dependencies/route.ts` | The route. |
| `src/components/reportParts.ts` | The `dependencies` loader and the part name. |
| `src/components/OwnDependencies.tsx` | The list, inside the Ecosystem card. |
| `src/components/EcosystemRecord.tsx`, `DeathCertificate.tsx` | Mount it. |
| `src/lib/copy.ts` | `OWN_DEPS_COPY`. |

## Rules (in `buildOwnDependencies`)
Per package, in order:
1. Private or local: `private`.
2. Latest unknown (no answer, or no valid version): `unknown`.
3. Installed unknown (range): `range`.
4. Installed equals latest: `current`.
5. Otherwise: `behind`.

Advisories: exact installed version only. OSV count `null` gives `unknown`, `0` gives `none`, more gives `found`.

A version string is used only when `validVersion` accepts it. An invalid one is treated as unknown.

## Caching
The answer is cached for 10 minutes only when complete (every registry and OSV answer, or a 404, came back). A `no-manifest` answer is complete. An `unavailable` answer is never cached.

## Known limit
Two requests for the same repository at the same moment both run. Each is cached on its own when complete. The ecosystem service has a shared in-flight map; this one does not, to keep the first version small.

## Correctness properties
P1 to P8 in the requirements, tested with fast-check in `ownDependencies.property.test.ts`.