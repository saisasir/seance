# Requirements: Own dependencies in the ecosystem record

Roadmap item 5. The ecosystem record (`.kiro/specs/ecosystem-record`) reads the packages a repository publishes. It does not read the repository's own dependency list, so a developer cannot see whether the project itself is built on outdated or vulnerable packages. This feature adds that list inside the Ecosystem card.

It adds no account, no database, no background job and no new outside host. It does not change `/api/autopsy`, the status rules, the Revival Score or the ecosystem record's own fields.

## Honesty rules
- "Behind latest" only means the installed version is an exact version that differs from the latest published version. This check does not say how far behind it is.
- A version taken from a range (for example `^4.19.2`) is not an installed version. Without a lockfile the installed version is unknown, and the row says so.
- "No advisories found" and "advisories unknown" are different statements. An OSV request that failed gives "unknown".
- Private and local specs (`file:`, `link:`, `workspace:`, `git+`, URLs, paths) are never sent to any service.
- Dev dependencies are listed as a count and are not checked.

## Requirement 1: Where the list comes from
1. `POST /api/report/dependencies` with `{ url }` SHALL read the root files `package.json`, `package-lock.json`, `requirements.txt` and `pyproject.toml` from the repository, using the fixed names only, through the existing GitHub client.
2. WHEN none of the four files exists THEN the answer SHALL be state `no-manifest`, which is a fact and SHALL be cached.
3. WHEN a file could not be read because GitHub did not answer THEN the answer SHALL be state `unavailable` and SHALL NOT be cached.
4. WHEN a file exists but cannot be parsed THEN the answer SHALL be state `unreadable`.
5. The parser SHALL be `parseManifestFiles` with dev packages off. A lockfile next to a `package.json` SHALL supply the installed versions.

## Requirement 2: Bounds
1. At most 25 runtime packages SHALL get a row. Any others SHALL be counted in `skipped`. Only the rows that are looked up cost requests.
2. At most 25 registry requests (deps.dev, one per package) and one OSV batch request SHALL be made per answer, with at most 6 in flight at once.
3. A runtime or dev count SHALL be shown even when no row is shown.

## Requirement 3: What a row says
1. Each row SHALL carry the name, the requested spec as written, the installed version (or unknown), the latest published version (or unknown), a status and one plain recommendation.
2. Status SHALL be one of:
   - `current`: the installed version is exact and equal to the registry's default version (normally its latest stable release).
   - `behind`: the installed version is exact and differs from the registry's default version.
   - `range`: the spec is a range, so the installed version is unknown. The default version is shown. A range can name a version newer than the default, so the default alone never says a range is outdated.
   - `unknown`: the latest version could not be found, or the registry did not answer.
   - `private`: a private or local spec. Not looked up. No link, no version.
3. Advisories SHALL be read from OSV for the exact installed version only, and SHALL be one of `none` (OSV answered with no advisory), `found` (with a count), `unknown` (the OSV request failed) or `not-checked` (no exact installed version, or a private spec).
4. The recommendation SHALL be built by code from the status and the advisory state, in fixed plain sentences, and SHALL be at most 240 characters.
5. A registry link SHALL be built by code from the validated name, only for npm and PyPI.

## Requirement 4: Showing it
1. The list SHALL sit inside the Ecosystem record card, below the packages, under a heading "Your own dependencies".
2. The card SHALL show the counts (current, behind, range, unknown, private, with advisories), and say when some answers are missing.
3. The list SHALL be collapsed behind a real button with `aria-expanded`, so the card stays short.
4. Each state SHALL have plain text with a next step: no manifest, unreadable, GitHub did not answer, and failed to load (with retry).
5. No text SHALL name or joke about a maintainer, owner or package author.

## Correctness properties
- **P1:** Status `current` only when the installed and latest versions are both exact and equal.
- **P2:** An unknown latest version never gives `current` or `behind`.
- **P3:** A range row never shows an installed version and never has an advisory state other than `not-checked`.
- **P4:** A private row has no version, no link and no advisory check.
- **P5:** At most 25 rows, and rows plus skipped equal the runtime packages.
- **P6:** An advisory state of `none` only comes from a count of zero. A failed request is `unknown`, never `none`.
- **P7:** Every link is a registry page built from a validated name.
- **P8:** The same input and time give the same output.

## Limits
Runtime dependencies only. Nested dependencies, transitive dependencies and other ecosystems (Cargo, Go, Maven) are not read. Advisories are read for the installed version only, not for the latest.