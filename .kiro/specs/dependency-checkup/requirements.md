# Requirements: Dependency check-up (`/checkup`)
## Introduction
The report judges one repository. A developer also needs to know about the packages their own project depends on.
`/checkup` takes a manifest (pasted, uploaded, or read from a public GitHub repository) and gives each package a health
class and a recommendation, each with plain reasons from evidence Séance collected.
Principle: code collects and decides. No AI is used. Nothing is stored. Missing data is "unknown", never a guess. "No
advisories found" and "advisories unknown" are different statements. This is the third page the product rules allow.
It makes no change to `/api/autopsy`, the status rules or the Revival Score.
## Glossary
- **Package**: one entry of the manifest: ecosystem (`NPM` or `PYPI`), name, the requested spec, the installed version
  (exact, or `null` when only a range is known) and kind (`runtime` or `dev`).
- **Private or local**: a spec that is `file:`, `link:`, `workspace:`, `git+`, `git:`, a URL, or a path.
- **Fast check**: deps.dev, OSV and npm downloads. **Deep check**: the existing vital signs (GitHub) of the package's source repository.
- **Source repository**: the GitHub repository deps.dev lists for the package as `SOURCE_REPO`. It is usually declared by
  the package itself, so the page calls it "declared by the package" unless deps.dev marks the link as verified.
## Resolved conflicts
1. **Ranges.** No semver library. An exact pin is an installed version. A range gives `installed = null`, and the check
   says "installed version unknown, checked the latest version".
2. **Dev dependencies.** Runtime dependencies are checked by default. Dev dependencies are listed separately and checked only when the user turns them on.
3. **Unknown has no recommendation.** The five recommendations are Keep, Upgrade, Monitor, Adopt Fork, Migrate. A package classed Unknown gets none, and the row says what to do (look it up by hand or run the scan again).
4. **Severity** comes from OSV's `database_specific.severity` (LOW, MODERATE, HIGH, CRITICAL) only. Vectors are not scored. When it is missing the severity is "unknown", and is never treated as low.
5. **Deep check.** At most 10 packages, riskiest first, only with a source repository from deps.dev. Each costs up to 9 GitHub calls, and checking for a community fork costs up to 11 more. A scan has a budget of 130 estimated GitHub calls. The result says when the budget was reached.
## Requirement 1: Manifest parsing (`src/lib/manifest`)
1. THE parser SHALL read `package.json`, `package-lock.json` (v1, v2, v3), `requirements.txt` and `pyproject.toml` (PEP 621 `[project] dependencies`, and `[tool.poetry.dependencies]` and its dev group). The format SHALL be found from the file name, or from the content when there is no name.
2. INPUT over 200 KB (counted in bytes) SHALL be refused with the typed error `TOO_LARGE`. Unreadable input SHALL give `UNREADABLE`, an unrecognised format `UNKNOWN_FORMAT`, and a manifest with no packages `NO_PACKAGES`.
3. AT MOST 150 packages SHALL be kept. The result SHALL say how many were skipped.
4. A private or local package SHALL be marked `private-or-local` and SHALL NOT be sent to any network service.
5. PyPI names SHALL be normalised per PEP 503. Only an exact pin (`==1.2.3`) is an installed version. A lockfile gives installed versions for npm names.
6. THE parsers SHALL never throw, SHALL use no backtracking-prone pattern, SHALL use `Map` for names and never write `__proto__`, `constructor` or `prototype` keys into a plain object.
## Requirement 2: Triage (`src/lib/triage.ts`)
1. A package SHALL get one class: Healthy, Finished-Stable, Watch, Critical or Unknown, and a recommendation (Keep, Upgrade, Monitor, Adopt Fork, Migrate) except Unknown, which has none.
2. THE rules SHALL be applied in this order, the first that matches deciding:
   1. Private or local: Unknown ("not looked up").
   2. Deprecated (the installed version, or the latest when the installed one is unknown), or the source repository archived: Critical. Upgrade when only the installed version is deprecated and the latest is not. Adopt Fork when an active fork with real changes exists, else Migrate.
   3. Advisories on the installed version (the latest when the installed one is unknown):
      - not on the latest version: Upgrade. Critical for severity high or critical, else Watch.
      - also on the latest version: Critical with Migrate, or Monitor when the deep status is alive. Adopt Fork when the deep status is dead and an active fork exists.
      - on the latest version being unknown: the class by severity, and Monitor, because an upgrade is not confirmed.
   4. Deep status dead: Critical. Adopt Fork with an active fork, else Migrate.
   5. THE registry does not know the package, or any data needed for a clean verdict failed (registry, advisories of the checked version, deprecation flag): Unknown.
   6. Deep status complete: Finished-Stable, Keep.
   7. Decay evidence (latest release 730 days or more ago, or Scorecard Maintained below 3) or a single contributor: Watch, Monitor.
   8. Deep status alive: Healthy, Keep.
   9. Not deep-checked: a release under 365 days ago gives Healthy, Keep. 365 days or more gives Watch, Monitor. An unknown release date gives Unknown.
3. UNKNOWN SHALL never be Healthy, and "advisories unknown" SHALL never be read as "no advisories". Each row SHALL say "not deep-checked" or "deep check failed" when that applies.
4. EVERY result SHALL carry `reasons` (plain sentences) and `evidence` (for each reason, the source it came from).
## Requirement 3: Stream (`src/lib/ndjson.ts`)
1. THE stream SHALL carry JSON lines: `start`, `package`, `deep`, `done`, `error`, each checked by a Zod schema.
2. THE line splitter SHALL join lines that arrive in several chunks, refuse a line over 256 KB, and drop invalid or unknown lines without throwing.
## Requirement 4: Share link (`src/lib/checkupShare.ts`)
1. THE link SHALL hold only package names and exact versions, no private or local entry, and not the file. It lives in the URL hash, which the browser does not send. Decoding SHALL validate with Zod and cap the size (at most 150 entries and 8 KB).
## Requirement 5: TRIAGE.md (`src/lib/triageMd.ts`)
1. THE text SHALL be built by code. Every name and reason SHALL go through `textSafety` and Markdown escaping. Links SHALL go only to npmjs.com, pypi.org, github.com, osv.dev and deps.dev.
## Requirement 6: Server
1. `POST /api/checkup` SHALL take `{ manifest, filename? }` or `{ githubUrl }`, validated by Zod, with a 256 KB body cap, 3 scans a minute per IP and a shared ceiling of 5 a minute across all callers (changed from 12 on 2026-12-02 after a security review: a scan can cost up to 130 GitHub calls), and SHALL stop when the client disconnects.
2. THE fast check SHALL run at most 6 requests at once. OSV queries SHALL go in batches of at most 100. Hosts: api.deps.dev, api.osv.dev, api.npmjs.org, api.github.com.
3. A GitHub URL SHALL read only the root files `package.json`, `package-lock.json`, `requirements.txt` and `pyproject.toml`, at most 200 KB each.
4. A failed source SHALL make that part unknown. It SHALL NOT fail the scan. Only an error with no usable manifest ends the stream with an `error` event.
5. Logs SHALL hold the source, the code and the status only.
## Requirement 7: Page
1. THE page SHALL offer a textarea, a file picker (`.json`, `.txt`, `.toml`, checked for size in the browser) and a GitHub URL field, and SHALL show before scanning: "Package names are sent to deps.dev, OSV and npm to look them up. Private and local packages are never sent. Nothing is stored."
2. RESULTS SHALL stream in: a summary of counts per class, a table (class as text and colour, recommendation, short reasons, links built by code), a detail per package, a filter by class, "Copy share link" and "Download TRIAGE.md".
3. EVERY error SHALL say what happened and what to do next, including "scan interrupted, run it again".
4. THE home page SHALL have a plain link to `/checkup`.
