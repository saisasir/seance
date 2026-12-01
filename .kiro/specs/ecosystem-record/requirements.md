# Requirements: Ecosystem record

## Introduction

The report knows a repository from GitHub's side: commits, issues, forks. It does not know what the world sees of the
project's published packages: whether the latest release is deprecated, whether it has known security advisories, which
license it ships under, how widely it is downloaded, and how the OpenSSF Scorecard rates the repository.

This feature answers product questions 2 and 5 with registry evidence: "Why did it become inactive?" and "What should a
developer do next?". It adds an **Ecosystem record** section to the report.

Principle: code collects and decides. No AI is used. Every fact is shown with its source, every link is built by code,
and missing data is "unknown", never a guess. "No advisories found" and "advisories unknown" are different statements.

This feature extends `.kiro/specs/community-fixes` (same delivery pattern). It adds no accounts, no database and no
background jobs. It makes no GitHub calls of its own, and does not change `/api/autopsy`, the status rules or the Revival
Score. Every test mocks the network.

## Glossary

- **Package**: a published package that deps.dev maps to this repository (npm, PyPI, Cargo, Go, Maven, NuGet, RubyGems).
- **Latest version**: the version deps.dev marks as the default.
- **Advisory**: a security advisory hosted by OSV, listed by deps.dev for a package version.
- **Source answered**: the request got a usable reply. A 404 from deps.dev means "not known there", which is a fact.
- **Complete**: every request that was made got an answer (a reply or a 404).

## Resolved conflicts

1. **OSV as its own source.** The roadmap listed OSV separately. deps.dev lists advisory IDs that are OSV IDs and serves
   their details (`GetAdvisory`), so deps.dev alone covers it. One fewer host, and the allowed hosts stay `api.deps.dev`
   and `api.npmjs.org`.
2. **"Installed version".** A single repository has no installed version. The record describes the latest published
   version, and says so.
3. **PyPI downloads.** There is no official free API. Weekly downloads are shown as "unknown" for every system except npm.
4. **Dependencies of the repository.** Checking the repository's own dependency list is the job of the check-up page
   (milestone 2, stretch), which reuses the same clients. This section covers the repository's published packages.
5. **Call budget.** At most 3 packages per report, 5 advisories per package and 8 in total, so a report makes at most
   about 22 deps.dev calls and 3 npm calls, and none to GitHub.

## Requirement 1: Data sources

1. THE deps.dev client SHALL use `GET /v3/projects/{id}` (Scorecard), `GET /v3/projects/{id}:packageversions` (packages
   built from the repository), `GET /v3/systems/{system}/packages/{name}` (versions, latest, deprecation),
   `GET /v3/systems/{system}/packages/{name}/versions/{version}` (licenses, advisory IDs) and `GET /v3/advisories/{id}`
   (advisory title, aliases, severity), all on `https://api.deps.dev`.
2. THE npm client SHALL use `GET https://api.npmjs.org/downloads/point/last-week/{name}`, for packages of system NPM only.
3. EVERY response SHALL be validated with Zod. Every path value SHALL be encoded. Redirects SHALL NOT be followed.
   Requests SHALL have a 10-second timeout and go through an injectable fetch.
4. A 404 SHALL mean "not known to that source" and SHALL NOT be an error. A 429 SHALL be `RATE_LIMITED`, other failures
   `UPSTREAM_ERROR`, and a thrown fetch `NETWORK_ERROR`. Each is a typed error.
5. AT MOST 6 requests SHALL run at the same time.
6. SUCCESSFUL answers and 404s from deps.dev SHALL be cached in memory for 6 hours, per request path. Failures SHALL NOT.

## Requirement 2: What the record says

1. THE record SHALL contain the Scorecard when deps.dev has one: the overall score (0 to 10), its date, and each check's
   name and score. A check score below 0 SHALL be shown as "did not run".
2. THE record SHALL list up to 3 packages. For each: system, name, latest version, its publish date and age in days, the
   number of published versions, whether the latest version is deprecated and why, its licenses, its advisories, and (npm
   only) weekly downloads.
3. EVERY value SHALL be a fact from a source, or `null`, shown as "unknown". An advisory count SHALL be `null` when the
   version request failed, and `0` only when the source answered with none.
4. FREE TEXT from a registry (deprecation reason, advisory title) SHALL be shown as plain text, capped at 200 characters.
5. WHEN more than 3 packages are mapped to the repository THEN the record SHALL say so.
6. WHEN deps.dev knows no package for the repository THEN the record SHALL say that, as a fact about deps.dev. WHEN
   deps.dev did not answer THEN the record SHALL say the packages are unknown.

## Requirement 3: Signals

1. THE record SHALL list signals for each package, decided by fixed rules, each with a plain sentence:
   1. **Deprecated**: the latest version is deprecated (concern).
   2. **Advisories**: the latest version has one or more advisories (concern), with the highest severity found.
   3. **No new release**: the latest version is at least 730 days old (concern), or at least 365 (note).
   4. **License**: no license is listed (note), or it is "non-standard" (note).
   5. **Wide use**: weekly downloads are 100,000 or more AND the package is deprecated, has advisories, or has had no
      release for 730 days (concern).
   6. **Scorecard Maintained**: the Scorecard's Maintained check scores 0 (concern); the overall score is below 4 (note).
2. A package's level SHALL be `concerns` when it has a concern, `none-found` when it has none and at least one source
   answered for it, and `unknown` otherwise. THE words SHALL be "Concerns found", "No concerns found in the sources that
   answered", and "Unknown".
3. "No concerns found" SHALL NOT be shown as "safe".

## Requirement 4: Delivery

1. THE section SHALL load from `POST /api/report/ecosystem` with body `{ url }`, after the certificate is shown, with no
   AI call and no button.
2. THE route SHALL use the existing report-section rate limit (20 a minute per IP) and the 32 KB body cap.
3. THE vital signs it needs SHALL come from the existing vitals cache, so the canonical repository name is used.
4. A COMPLETE record SHALL be cached for 30 minutes per repository. A partial record SHALL NOT be cached.
5. THE UI SHALL show a loading state, an error state with a retry, and the record. It SHALL say which sources answered
   and which did not, and where something is unknown, what that means.
6. EVERY link SHALL be built by code: the package's registry page, and `https://osv.dev/vulnerability/{id}` for an
   advisory, from validated names and IDs.

## Requirement 5: Use by the recovery plan

1. WHEN the ecosystem record is already cached THEN the recovery plan's evidence catalogue SHALL include one entry for
   the Scorecard (`SCORECARD`) and one for each package (`ECO-1`, `ECO-2`, `ECO-3`), written by code from the record.
2. WHEN it is not cached THEN the catalogue SHALL contain an `ECOSYSTEM` entry saying the registry facts are unknown. A
   plan SHALL NOT start the ecosystem requests, so it costs no extra calls.
3. THE `DEPENDENCIES` entry SHALL keep saying that the repository's own dependency list is not checked.
