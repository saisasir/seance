# Tasks: Dependency check-up

- [x] 1. Pure logic in `src/lib`: `manifest/` (package.json, package-lock.json, requirements.txt, pyproject.toml, 200 KB and 150-package caps), `triage.ts`, `ndjson.ts`, `checkup.ts`, `checkupShare.ts`, `triageMd.ts`, with fast-check properties.
- [x] 2. Server: `osv.ts`, `registryPost.ts`, `checkupService.ts` (bounded concurrency, deep-check budget), `checkupHandler.ts`, `POST /api/checkup` (NDJSON stream, own rate limit), GitHub root-file intake.
- [x] 3. UI: `CheckupForm`, `CheckupResults` (filter, detail, share link, `TRIAGE.md`), `useCheckup`, `CheckupScreen`, page `/checkup`, link on the home page. 9 screen tests with axe.
- [x] 4. Deliberate-bug checks, 2026-12-02. Caught: advisories-unknown no longer gives Unknown, unknown registry no longer gives Unknown, private/local package classed from data, private package sent to the network, package cap not enforced, manifest size cap removed, NDJSON line cap removed (a test was added first, because the first run was NOT caught), share link includes private packages. Not testable: adding a host to the link allow-list is a no-op unless a link to it is built.

Cut: the lockfile is read only for installed versions of direct dependencies, and `TRIAGE.md` and the share link cover registry packages only.