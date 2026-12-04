# Séance: Implementation Roadmap

Status: **approved and carried out, 2026-12-01 to 2026-12-02.** Milestones M1 to M3 are built; M2.3 (alternatives comparison) and M2.5 (`/checkup`) were cut on 2026-12-01 and built on 2026-12-02 (see `.kiro/specs/alternatives-comparison` and `dependency-checkup`). Clinical Mode, Playwright and the repository's own dependency list in the ecosystem record were not built. A redesign of the report layout followed (`.kiro/specs/report-layout`). This file keeps the audit as it was on 2026-12-01, so the baseline table and the file counts below are from then. On 2026-12-02 there are 104 test files and 1,922 tests, and all pass.
Audit date: 2026-12-01, against commit `67ebd71` on `main` (clean working tree).

> **Deadline:** the Kiroween 2026 submission period ends **December 4, 2026, 2:00 pm Pacific** (December 5, 3:30 am IST), per the search result for [kiroween.devpost.com/rules](https://kiroween.devpost.com/rules). The full rules page returned HTTP 403 to Kiro's fetch tool, so the other requirements below come from your list and must be checked on the page itself. The **Hackathon plan** section is what gets built before the deadline. Sections A to J describe the full roadmap, and whatever is not finished by the deadline stays there as future work.

---

## Hackathon plan (December 1 to 4)

Rule for every task: it is merged only when the related tests, `npm test`, `npm run typecheck` and `npm run build` pass. **Feature freeze: December 3, 11:59 pm IST.** After the freeze, only fixes, deployment and the submission.

### Milestone 1: A meaningful resurrection plan (December 1 to 2)

**Status: done.** M1.1 steering, M1.2 agents, M1.4 community fixes and M1.5 recovery plan are built, tested and reviewed. M1.3 was built as one static route per section (`/api/report/community`, `/api/report/plan`) instead of one `[part]` route, with no shared upstream client yet because nothing needed it. M1.6 changed: the plan has its own `RECOVERY_PLAN.md` and JSON downloads, and `RESURRECT.md` is unchanged (see `.kiro/specs/recovery-architect`, resolved conflict 5). M1.7: `security-reviewer` and `test-reviewer` each ran on both features; the plan feature had a security review, a re-review and three rounds of deliberate-bug checks (34 mutations, all caught).

The core already works: a URL gives status, score, cause of death and 3 to 6 resurrection steps. This milestone turns those steps into a real recovery plan, backed by evidence.

| # | Task | Roadmap ref | Kiro evidence |
| --- | --- | --- | --- |
| M1.1 | Update steering (`product.md`, `tech.md`, `voice.md`, new `external-apis.md`) | G.1 | Steering |
| M1.2 | Create `security-reviewer` and `test-reviewer` custom agents | G.4 | Custom agents |
| M1.3 | Staged report parts route `POST /api/report/[part]` + shared upstream client | F.1, step 1b | Spec `community-fixes` |
| M1.4 | **Community Fixes Waiting**: recent open PRs + fork compares, drop bots, drafts and docs-only changes, deterministic "what changed" | step 4 | Spec, fast-check properties, deliberate-bug check |
| M1.5 | **AI Resurrection Architect**: on-demand button, evidence catalogue with IDs, Critical to Low priorities, unknown IDs dropped by code | step 5 | Spec `recovery-architect`, hallucination tests |
| M1.6 | Plan added to `RESURRECT.md`, plus a JSON export button | step 8 (part) | |
| M1.7 | `security-reviewer` and `test-reviewer` run on M1.3 to M1.6; findings fixed | step 27 (part) | Agent use |

### Milestone 2: Innovative features (December 2 to 3)

In priority order. Anything not finished at the freeze is cut and listed as future work.

| # | Task | Roadmap ref | Why this order |
| --- | --- | --- | --- |
| M2.1 | **Ecosystem Record**: the repo's own package (deprecated, advisories, license, Scorecard, weekly npm downloads) and a fast check of the dependencies in its root `package.json` or `requirements.txt` | step 3 | Covers "dependency and technology compatibility checks" |
| M2.2 | **Project Death Timeline**: verified events vs inferred trends, no death date | step 2 | Mostly existing data plus 2 GitHub calls; strong visual for the demo |
| M2.3 | **Living Alternatives comparison**: activity, last release, license, Scorecard, strengths and limitations from data | step 6 | Extends the existing verified alternatives |
| M2.4 | Stretch: **Resurrection Simulator**, client-side, reuses `revivalScore()` on a copy | steps 10 to 13 | Pure code, cheap, demo-friendly |
| M2.5 | Stretch: minimal **`/checkup`**: paste a `package.json` or `requirements.txt`, reuse the M2.1 engine, no deep checks | steps 14 to 18 | Only if M2.1 to M2.4 are done |

**Cut until after the hackathon:** Clinical Mode, streaming, deep checks, lockfile and `pyproject.toml` parsing, TRIAGE.md, share links for scans, Playwright, ESLint. No new npm dependencies are added before the deadline, which keeps build risk low.

### Milestone 3: Compliance check (December 3)

| Requirement (your list; confirm on the rules page) | Current evidence | Action |
| --- | --- | --- |
| Public GitHub repository | Remote `github.com/saisasir/seance` | Confirm it is public |
| `.kiro/` in the repo | At root, committed, not gitignored | Commit the new specs, steering and agents |
| Open-source license | MIT `LICENSE` at root | None |
| New project, created in the submission period | First commit 2026-11-28, after the October 30 start | You confirm no code was written before October 30 |
| Disclose pre-existing work | `case-studies/co-revived` is a port of [tj/co](https://github.com/tj/co) (MIT); npm dependencies; saved sample reports built from public GitHub data | Add a "Third-party work" section to the README and Devpost |
| Kiro usage explanation | `docs/KIRO_WRITEUP.md` | Update with the new specs, agents, hooks and MCP use that actually happened |
| Category | Resurrection | Select it on Devpost |

### Milestone 4: Deploy and test (December 3 to 4)

| # | Task | Who |
| --- | --- | --- |
| M4.1 | Push to `main`, deploy on Vercel, set `GOOGLE_API_KEY`, `GITHUB_TOKEN`, `DAILY_AI_LIMIT` | You (Kiro gives the checklist) |
| M4.2 | Smoke test the live URL: `/api/ping`, the 3 example graves, 5 other repos, a bad URL, a repo with no package file | Kiro writes the list, you run it in the browser |
| M4.3 | Phone-width check at 375 px and desktop at 1280 px, in both themes | You, with Kiro fixing what you find |
| M4.4 | Regenerate saved sample reports (`npm run samples`), so the examples still work if the AI quota runs out during judging | Kiro |

### Milestone 5: Submit (December 4, finish by 10:00 am PT / 11:30 pm IST on Dec 4)

| # | Task | Who |
| --- | --- | --- |
| M5.1 | README: problem, features, architecture, setup, APIs, limits, third-party work | Kiro |
| M5.2 | `docs/DEVPOST.md`: project description and Kiro usage text to paste into Devpost | Kiro drafts, you edit |
| M5.3 | Demo video script under 3 minutes | Kiro drafts |
| M5.4 | Record the video, upload it publicly to YouTube, take screenshots | You |
| M5.5 | `HACKATHON_READINESS.md` with each requirement, evidence and status | Kiro |
| M5.6 | Submit on Devpost | You |

Baseline at audit time:

| Check | Result |
| --- | --- |
| `npm test` (Vitest) | 170 test files, 2,816 tests, all passing (latest commit) |
| `npm run typecheck` | passes (strict mode) |
| Lint | **not configured** (no ESLint, no `lint` script) at the audit. Added later: ESLint flat config and `lint` script, commit `affdcf8` |
| Deployment config | none in repo (no `vercel.json`); relies on Vercel's Next.js defaults |
| Git | 9 commits, first `2026-11-28 22:29 +0530`, remote `github.com/saisasir/seance` |
| `.kiro/` | at repo root, **not** gitignored (`git check-ignore` finds no rule) |
| License | MIT (`LICENSE`) |

---

## A. Existing architecture

**Stack:** Next.js 16 App Router, React 19, TypeScript 5.9 strict, Tailwind 4, Zod 4, Vitest 4, fast-check 4, Testing Library, axe-core. Five runtime dependencies in total. No database, no accounts, no background jobs.

**Layers** (enforced by `.kiro/steering/tech.md`):

| Layer | Folder | Role |
| --- | --- | --- |
| Pure logic | `src/lib` (58 files) | Parsing, status rules, score, formatting, copy, schemas. No network. |
| Network | `src/server` (25 files) | GitHub REST client, Gemini and Anthropic clients, services, route handlers. |
| UI | `src/components` (39 files) | Client components for both pages. |
| Routes | `src/app` | 2 pages, 4 API routes. |
| Test helpers | `test/` | `fakeGitHub.ts`, `fixtures.ts`, `statusSignals.ts`, DOM setup. |

**Request flow today**

```mermaid
flowchart LR
  U[Browser: /report/owner/repo] -->|POST /api/autopsy| H[createUrlRouteHandler<br/>rate limit 10/min/IP, Zod body]
  H --> S[autopsyService<br/>report cache 10 min]
  S -->|daily cap check| V[vitalsService<br/>vitals cache 10 min]
  V --> G[github.fetchSnapshot<br/>9 REST calls]
  V --> C[computeVitalSigns<br/>classifyStatus + revivalScore]
  S --> A[AI: Gemini or Claude<br/>max 2 attempts]
  A --> F[finalize: date checks,<br/>status rules, alternatives via GitHub search]
  F --> R[reportSchema.safeParse → JSON]
  S -.on GitHub or budget failure.-> SR[saved example report]
```

**Key mechanics**

- **Composition root:** `src/server/engine.ts` `createEngine()` wires the GitHub client, AI client (`AI_PROVIDER`), caches, `DailyCounter` and one `SlidingWindowRateLimiter(10, 60s)`. `src/server/instances.ts` holds one engine per server instance.
- **GitHub:** REST only. Injectable `FetchFn`, 10 s timeout, manual same-origin redirects (token never leaves `api.github.com`), Zod-validated bodies, typed `GitHubError` (`REPO_NOT_FOUND`, `GITHUB_RATE_LIMITED`, `NETWORK_ERROR`, `UPSTREAM_ERROR`). Six required calls plus three fail-soft optional calls (release, merged PRs, CI). Up to 3 extra search calls for alternatives. **About 12 GitHub calls per uncached report.**
- **Errors:** `Result<T, E>` (`src/lib/result.ts`) and `EngineError` with 10 codes mapped to HTTP statuses (`src/lib/errors.ts`). Services catch only their own typed errors and rethrow the rest.
- **State:** in-memory `TtlCache`, rate limiter and daily AI counter, all per server instance.
- **Streaming:** none. Every route returns one JSON body.
- **UI data loading:** the report page is a server component shell; `ReportView` fetches `/api/autopsy` on the client and validates the body with `reportSchema`.
- **Theme:** `src/lib/theme.ts` with a localStorage key and a pre-paint init script (no flicker).

## B. Existing features (verified in code)

| Claimed feature | Verified | Where |
| --- | --- | --- |
| GitHub repository analysis | Yes | `src/server/github.ts`, `src/lib/vitals.ts` |
| Alive / Complete / Dead | Yes, deterministic, 4 ordered rules, README phrases never decide alone | `src/lib/status.ts` |
| Cause of death | Yes, AI-written, schema-checked | `src/lib/autopsy.ts`, `autopsyPrompt.ts` |
| Repository statistics | Yes | `VitalSignsList.tsx` |
| Commit activity | Yes, commits per year for 5 years from a 100-commit sample, bots excluded | `TimelineChart.tsx`, `vitals.ts` |
| Issues and pull requests | Yes: unanswered %, close rate, open PR backlog, oldest PR age | `vitals.ts` |
| Revival Score | Yes, 7 parts summing to 100 | `src/lib/score.ts` |
| Evidence-backed findings | Yes: 13 evidence signals with direction, plus AI evidence list | `status.ts`, `StatusEvidence.tsx` |
| Resurrection steps | Yes, AI, 3 to 6 steps | `autopsy.ts` |
| Alternatives | Yes, AI suggests up to 3; kept only if GitHub search confirms (stars, not fork, not archived) | `alternatives.ts`, `alternativesVerifier.ts` |
| AI explanations | Yes; time of death and every other date in the text checked against real dates | `autopsyChecks.ts` |
| Report page | Yes | `src/app/report/[owner]/[repo]/page.tsx`, `DeathCertificate.tsx` |
| RESURRECT.md download | Yes | `src/lib/resurrect.ts` |
| Share link | Yes, regenerates the report | `src/lib/shareLink.ts` |
| Report without AI | Yes, numbers shown with a reason when AI fails | `autopsyService.ts`, `ReportNotices.tsx` |
| Saved example reports | Yes, 3, used only when live data fails | `src/lib/sampleReports/` |
| Dark mode | Yes | `theme.ts`, `ThemeToggle.tsx`, `Halloween.tsx` |
| Accessibility | Yes: axe checks in component tests, reduced motion, SR tables | component tests |
| Benchmark | Yes, 15 labelled repos, no AI | `benchmark/` |
| Database, accounts, payments | None, by design | `.kiro/steering/product.md` |

## C. Missing features

| Requested feature | What exists | Gap |
| --- | --- | --- |
| Project Death Timeline | Commits-per-year bar chart | No event timeline, no release history (only latest release), no issue dates, no verified/inferred distinction |
| Ecosystem Intelligence | Nothing from package registries | deps.dev, OSV, npm downloads, Scorecard, the repo's own dependencies |
| Community Resurrection Intelligence | 5 most recently pushed forks, counted for the score | No ahead-by commits, no changed files, no open PR titles or authors, no filtering of docs-only forks |
| AI Resurrection Architect | AI writes 3 to 6 resurrection steps | No structured 12-part plan, no evidence IDs, no priority levels |
| Living Alternatives Finder | Up to 3 verified names with a link | No comparison (activity, releases, license, scorecard), no strengths or limitations |
| Resurrection Simulator | Nothing | All of it |
| Dependency Check-up `/checkup` | Nothing | Page, parsers, engine, streaming, triage, deep checks |
| Coroner / Clinical modes | Coroner voice only, light and dark themes | Copy split, clinical palette, mode switch |
| Export Center | RESURRECT.md | TRIAGE.md, JSON, Markdown |
| Lint | None at the audit. Added later: ESLint config and script (commit `affdcf8`) | ESLint config and script |
| Responsive / mobile testing | None automated | Either Playwright or a documented manual check |
| Custom Kiro agents | None (README says so) | Create and actually use them |
| `HACKATHON_READINESS.md` | None | Write after reading the official rules |

## D. Existing file structure (abridged)

```
.kiro/
  hooks/        secret-guard.json, test-on-save.json, voice-check.json
  settings/     mcp.json (GitHub MCP, token from env)
  specs/        8 specs: core-engine, ai-autopsy, seance-ui, status-and-hardening,
                pulls-disabled-404-fix, readme-signal-precision,
                deprecated-signal-precision, signal-depth
  steering/     product.md, tech.md, voice.md
benchmark/      repos.json, run.ts
case-studies/   co/ (diagnosis), co-revived/ (typed port + tests), diagnose.ts
docs/           KIRO_WRITEUP.md
scripts/        generate-samples.ts, loadEnv.ts
src/app/        page.tsx, layout.tsx, report/[owner]/[repo]/page.tsx,
                api/{autopsy,vitals,health,ping}/route.ts
src/components/ 39 files (DeathCertificate, ReportView, TimelineChart, Gauge, ...)
src/lib/        58 files (vitals, status, score, schemas, copy, autopsy*, ...)
src/server/     25 files (github, engine, services, gemini, anthropic, ...)
test/           fakeGitHub.ts, fixtures.ts, statusSignals.ts, setup files
```

## E. Proposed new file structure

New files only. Existing files keep their names. `*` marks an existing file that is extended.

```
src/lib/
  copy/                     # replaces copy.ts (copy.ts re-exports during migration)
    types.ts                # Copy type: every key both voices must provide
    coroner.ts              # today's text, moved unchanged
    clinical.ts             # plain technical wording
    index.ts                # copyFor(mode)
  voiceMode.ts              # like theme.ts: storage key, resolve, init script
  evidence.ts               # Evidence catalogue: stable IDs (E1..En) for PRs, forks,
                            # commits, packages, versions, advisories, repos
  timeline.ts               # buildDeathTimeline(): verified events + inferred trends
  packageRef.ts             # ecosystem + name normalization (PEP 503), keys
  ecosystemFacts.ts         # deps.dev/OSV/npm data → EcosystemFacts (unknown-aware)
  triage.ts                 # buckets + verdicts, deterministic
  blastRadius.ts            # downloads × maintenance → risk level
  communityFixes.ts         # rank PRs and forks, drop bots, drafts, docs-only changes
  alternativesCompare.ts    # comparison rows, strengths and limitations from data
  recoveryPlan.ts           # plan schema + checks (unknown evidence IDs dropped)
  recoveryPrompt.ts         # prompt builder for the architect
  simulator.ts              # scenario → modified score inputs → revivalScore()
  manifest/
    index.ts                # detect format, size and count caps, dedupe
    packageJson.ts
    packageLock.ts
    requirements.txt.ts → requirements.ts
    pyproject.ts
  ndjson.ts                 # stream event schema + line splitter
  scanHash.ts               # share link: package list in URL hash
  exports/
    reportJson.ts           # full report export + schema
    reportMd.ts
    triageMd.ts
  schemas.ts *              # new Zod schemas for every external response

src/server/
  upstream.ts               # shared JSON client: timeout, retry with jitter,
                            # bounded concurrency, typed UpstreamError
  depsDev.ts                # GetPackage, GetVersion, GetProject, GetProjectPackageVersions
  osv.ts                    # querybatch + vuln details
  npmDownloads.ts           # bulk last-week downloads
  github.ts *               # + releases list, recent PRs, fork compare, root files, file content
  timelineService.ts
  ecosystemService.ts       # shared by the report and /checkup
  communityService.ts
  alternativesService.ts
  recoveryPlanService.ts    # AI, under the daily cap
  checkupService.ts         # fast check → rank → deep checks (reuses vitalsService)
  streamHandler.ts          # POST → NDJSON response
  engine.ts *               # wires all of the above

src/app/
  checkup/page.tsx                  # third page
  api/report/[part]/route.ts        # timeline | ecosystem | community | alternatives | plan
  api/checkup/route.ts              # NDJSON stream

src/components/
  ModeToggle.tsx, ModeProvider.tsx
  ReportNav.tsx                     # in-page section navigation
  DeathTimeline.tsx
  EcosystemRecord.tsx
  CommunityFixes.tsx
  AlternativesCompare.tsx
  RecoveryPlan.tsx
  Simulator.tsx
  ExportCenter.tsx
  checkup/
    CheckupScreen.tsx, ManifestInput.tsx, BucketSummary.tsx,
    TriageTable.tsx, PackageDossier.tsx
```

## F. API integration strategy

### F.1 One architecture change: the report loads in stages

Today one request builds the whole report. Adding timeline, ecosystem, community, alternatives and plan data to that request would raise it from about 12 to about 27 GitHub calls plus 10 to 40 registry calls, and one slow source would hold up the whole page.

**Proposal:** keep `/api/autopsy` and its response schema exactly as they are. Add one route, `POST /api/report/[part]`, that loads each new section separately. The certificate appears as fast as it does today, and each new section shows its own loading, empty and error state.

| Part | Sources | GitHub calls | AI calls | Cache |
| --- | --- | --- | --- | --- |
| `timeline` | GitHub releases list, issues with dates, cached vitals | 2 | 0 | 10 min |
| `ecosystem` | GitHub root manifest, deps.dev, OSV, npm | 1 to 3 | 0 | 10 min (package data 6 h) |
| `community` | GitHub recent PRs, fork compares (5 max) | up to 6 | 0 | 10 min |
| `alternatives` | Verified alternatives from the cached report, GitHub repo + latest release, deps.dev scorecard | up to 6 | 0 | 10 min |
| `plan` | Evidence catalogue from the other parts | 0 | 1 (2 with retry) | 10 min |

- The `plan` part runs only when the user presses **Draft recovery plan**, so it does not double AI spend on every visit. It counts against `DAILY_AI_LIMIT`.
- The extra parts get their own rate limiter (proposed 40 requests a minute per IP), so one report does not use up the existing 10-a-minute autopsy limit.
- Without `GITHUB_TOKEN` (60 calls an hour), the extra GitHub-based parts are likely to fail. Each part then says so and the rest of the report still works.

### F.2 External APIs

All calls are server-side, go to fixed hosts, encode every path value with `encodeURIComponent`, use a 10 s timeout, validate with Zod, and fail soft into "unknown".

| Source | Endpoint | Used for | Auth | Notes |
| --- | --- | --- | --- | --- |
| deps.dev | `GET /v3/systems/{sys}/packages/{name}` | versions, default (latest) version, `isDeprecated`, `deprecatedReason`, publish dates | none | Systems: NPM, PYPI (others later) |
| deps.dev | `GET /v3/systems/{sys}/packages/{name}/versions/{v}` | licenses, `advisoryKeys`, source repo link | none | Links are "not verified" per the docs, so the repo is matched with GitHub before a deep check |
| deps.dev | `GET /v3/projects/{github.com/o/r}` | OpenSSF Scorecard (overall + checks such as Maintained), stars, open issues | none | This is how Scorecard data is read; no separate Scorecard call is planned |
| deps.dev | `GET /v3/projects/{id}:packageversions` | Which packages a repo publishes (for the single-repo Ecosystem Record) | none | Up to 1,500 versions; only distinct package names are kept |
| OSV.dev | `POST /v1/querybatch` | Advisory IDs for the installed version and for the latest version | none | Distinguishes "fixed by upgrading" from "no fix available" |
| OSV.dev | `GET /v1/vulns/{id}` | Summary, aliases (CVE/GHSA), severity, fixed versions | none | Only for IDs actually found |
| npm | `GET api.npmjs.org/downloads/point/last-week/{a,b,...}` | Weekly downloads | none | Bulk up to 128 unscoped names; scoped packages one per request |
| PyPI downloads | none | | | No official free API, so **always "unknown"** |
| GitHub | existing 9-call snapshot | Status, score, deep checks | `GITHUB_TOKEN` | Unchanged |
| GitHub | `GET /repos/{o}/{r}/releases?per_page=100` | Release history for the timeline | token | New, fail-soft |
| GitHub | `GET /repos/{o}/{r}/pulls?state=open&sort=updated&per_page=30` | Recently updated PRs (number, title, author, draft, URL) | token | New call, so the existing backlog query and its signal stay unchanged |
| GitHub | compare API, upstream default branch vs each active fork | `ahead_by`, commits, changed files | token | Exact cross-fork `basehead` format to be confirmed in the spec; at most 5 per report |
| GitHub | `GET /repos/{o}/{r}/contents/` + file content | Root manifest for the report and for `/checkup` URL intake | token | Max 3 calls; files over 200 KB rejected |

**Shared client (`src/server/upstream.ts`):** a bounded pool (6 concurrent), 2 retries on network errors, 429 and 503 with exponential backoff and jitter, `Retry-After` honoured up to a cap, no retry on other 4xx, and a typed `UpstreamError(source, code, status)`. The existing GitHub client keeps its own tested logic; only new calls are added to it.

**Caching:** new `TtlCache` instances: package, version, project, vulnerability and downloads data for 6 hours (bounded to a few thousand entries); section parts for 10 minutes. All in memory per instance, as today.

**New environment variables:** none required.

### F.3 Dependency engine (shared by the report and `/checkup`)

```mermaid
flowchart LR
  M[Parsed packages] --> FC[Fast check per package<br/>deps.dev + OSV + npm<br/>no GitHub calls]
  FC --> RK{Rank risk:<br/>deprecated, advisories,<br/>no release 12 months+,<br/>low Scorecard Maintained,<br/>source repo unknown}
  RK -->|top 10 within cap| DC[Deep check<br/>existing vitalsService]
  RK -->|rest| TR[triage.ts]
  DC --> TR
  TR --> OUT[Bucket + verdict + evidence<br/>streamed as NDJSON]
```

- **Buckets:** Healthy, Finished-Stable, Watch, Critical, Unknown.
- **Verdicts:** Keep, Upgrade, Monitor, Adopt Fork, Migrate.
- **Rules sketch** (deterministic, finalized in the spec, all property-tested):
  - Installed version deprecated, or source repo archived → Critical.
  - Advisories on the installed version and none on the latest → Upgrade (Critical or Watch by severity).
  - Advisories on both installed and latest → Critical, Migrate or Monitor depending on deep status.
  - Deep status `dead` with a fork that has source commits ahead → Adopt Fork; otherwise Migrate.
  - Deep status `complete`, no advisories, not deprecated → Finished-Stable, Keep.
  - Deep status `alive` with no concerns → Healthy, Keep.
  - Decay evidence or a single contributor → Watch, Monitor.
  - deps.dev does not know the package, or required data failed → Unknown. **Unknown is never Healthy.**
  - Skipped by the deep-check cap → classified from fast data only, labelled "not deep-checked".
- **Version ranges:** for `package.json` without a lockfile, the installed version is unknown. The engine checks the highest published version that satisfies the range and labels it as such. This needs a semver range library (see Open decisions). For Python specifiers other than `==`, the installed version is "unknown" and only the latest version is checked.

## G. Kiro Specs and Steering plan

### G.1 Steering changes (needed before the features)

| File | Change |
| --- | --- |
| `product.md` | Three pages: input `/`, report `/report/[owner]/[repo]`, check-up `/checkup`. Add the five product questions. Add "uploaded manifests are never stored". Keep: no login, no database, no payments, no background jobs, the honesty rule. |
| `tech.md` | Add deps.dev, OSV and npm as allowed sources; the staged report parts; NDJSON for `/checkup`; the caps (200 KB, 150 packages, 10 deep checks, 6 concurrent requests); no new secrets. |
| `voice.md` | Add Clinical Mode: plain technical wording, no jokes, no ghost guide; every error still says what happened and what to do next. Coroner Mode stays the default. |
| new `external-apis.md` | `inclusion: fileMatch` on `src/server/**`: timeout, Zod validation, fail-soft to unknown, never log bodies or tokens, encode path values. |

### G.2 New specs (one folder each in `.kiro/specs`)

| Spec | Covers roadmap steps |
| --- | --- |
| `voice-modes` | Copy split (early) and Clinical Mode visuals (step 7) |
| `death-timeline` | 2 |
| `ecosystem-record` | 3, plus the shared dependency engine |
| `community-fixes` | 4 |
| `living-alternatives` | 6 |
| `recovery-architect` | 5 |
| `export-center` | 8, 22 |
| `resurrection-simulator` | 10 to 13 |
| `dependency-checkup` | 14 to 21 |
| `final-hardening` | 24 to 29 |

Each spec has requirements, design (with fast-check properties and a deliberate-bug check, as the existing specs do) and tasks.

### G.3 Hooks

- Keep the existing three (`test-on-save`, `voice-check`, `secret-guard`). `voice-check` must learn that `src/lib/copy/clinical.ts` follows the clinical rules.
- Add one: `external-api-guard`, on save of `src/server/*.ts`, checks the `external-apis.md` rules.

### G.4 Custom agents (to be created with Kiro's agent creator and actually used)

| Agent | Used at |
| --- | --- |
| `security-reviewer` | End of every feature that adds an external call or user input; step 27 |
| `test-reviewer` | End of every feature: checks that properties and failure cases from the spec are tested |
| `ui-reviewer` | Steps 7, 24 to 26: voice, accessibility, both modes, mobile |
| `architecture-reviewer` | Steps 3, 14 and 20, where the engine is shared |

**MCP:** the configured GitHub MCP server is used to inspect real repositories (for example tj/co's open PRs and forks) when writing fixtures and checking community-fix rules. The Kiro write-up will list only the agents, hooks and MCP uses that actually happened.

## H. Security and performance risks

### Security

| Risk | Mitigation |
| --- | --- |
| **Private package names leak to third parties.** A `package.json` can contain `@company/internal-lib`; sending it to deps.dev, OSV and npm reveals the name. | A clear notice on `/checkup` before scanning. Packages with `file:`, `link:`, `workspace:`, `git+`, URL or path specifiers are never sent. Documented in the README privacy section. |
| Prompt injection through PR titles, fork names, README | AI never produces links or facts directly: it may only cite evidence IDs from the catalogue; code drops unknown IDs and builds every link itself. Output is schema-validated, as today. |
| Malicious manifest input | 200 KB cap before parsing, 150-package cap, `JSON.parse` plus Zod, data kept in `Map`s (no object merging), parsers written without backtracking regex, a property test that parsers never throw and finish quickly on long input. Files are never executed. |
| Markdown export injection | Titles and names escaped in Markdown; links only to `github.com`, `osv.dev`, `deps.dev`, `npmjs.com`. |
| SSRF | Only fixed hosts; no user-supplied URL is ever fetched except a parsed `github.com/owner/repo`. |
| Token leaks | Existing rules kept: token only in headers to `api.github.com`, never logged, never returned. No secrets in share links (they carry only package names and versions). |
| Abuse and cost | Separate rate limiters for report parts and `/checkup` (proposed 3 scans a minute per IP), deep-check cap, AI daily cap covers the plan. |
| NDJSON client | Line length cap, every event Zod-validated, aborted streams shown as "scan interrupted, run it again". |

### Performance

| Risk | Mitigation |
| --- | --- |
| Report latency grows | Staged parts load in parallel after the certificate. |
| GitHub quota: about 27 calls per full report, up to about 95 per check-up | Caches, deep-check cap of 10, deep checks reuse the vitals cache so opening a package's full report later costs nothing extra. |
| Cold check-up of 150 packages ≈ 450 registry requests at 6 concurrent | Estimated 20 to 40 s cold, much faster warm; rows stream as they finish. Measured in step 28. |
| Serverless time limit on the streaming route | `maxDuration` set on the route; the scan stops cleanly and reports which packages were not reached. The host's actual limit must be checked at deploy time. |
| Per-instance memory caches | Bounded entry counts. Shared cache stays out of scope (no database rule). |

## I. Testing strategy

- **Keep everything green:** all 1,159 existing tests must pass after every feature. `/api/autopsy` and the Revival Score keep their current behaviour; a regression test pins the score and status of the three saved sample reports and the benchmark fixtures.
- **Unit tests (Vitest):** every new server client with a fake `FetchFn`: success, 404, malformed body, timeout, 429 with retry, 503 then success.
- **Property tests (fast-check) on `src/lib`:**
  - Manifest parsers never throw on any string and round-trip generated manifests.
  - PEP 503 normalization is idempotent.
  - Triage: deprecated is always Critical; adding an advisory never improves a bucket; missing data never yields Healthy; same input gives the same output.
  - Deep-check selection never exceeds 10 and always picks the highest risks.
  - Community fixes never list bot authors, drafts, or docs-only changes.
  - Recovery plan checks: no output item cites an ID that is not in the catalogue.
  - Simulator: never changes the real score; each scenario's effect is bounded by the score part it touches.
  - Share hash: decode(encode(x)) = x.
  - Timeline: events are sorted, each verified event has a source, no event is labelled "death".
- **AI hallucination tests:** fake AI replies that invent a PR number, a fork, a package version, an advisory ID or a URL; each must be removed.
- **Component tests:** loading, empty, error and success states for every new section, in both modes, with axe checks and keyboard navigation.
- **Streaming tests:** route test reading the NDJSON stream; client test for rows arriving progressively and for an interrupted stream.
- **Export tests:** JSON export validates against its schema; Markdown snapshot structure; no secret-like strings.
- **Deliberate-bug checks:** as in the existing specs, break one triage or community rule at a time and confirm a test fails.
- **Lint, mobile layout:** see Open decisions.
- **Each feature is done only when:** related tests, full `npm test`, `npm run typecheck` and `npm run build` pass.

## J. Implementation roadmap (full, beyond the hackathon)

Before the deadline, the **Hackathon plan** section above takes priority. This is the complete order for afterwards. Your requested order is kept. Three changes are recommended (marked **R**) and need approval; without approval, the original order is used.

### Phase 1: Existing project autopsy

| # | Step | Main files | Size |
| --- | --- | --- | --- |
| 1 | Codebase audit (this document) | `IMPLEMENTATION_ROADMAP.md` | done |
| 1a **R** | Steering updates, custom agents, **copy split** into `copy/coroner.ts` with a `Copy` type (no visible change). Doing this first means every new section is written for both modes from the start, instead of being migrated in step 7. | `.kiro/steering/*`, `src/lib/copy/*` | S |
| 1b | Staged report parts route and shared upstream client | `api/report/[part]/route.ts`, `upstream.ts`, `engine.ts` | M |
| 2 | Project Death Timeline | `timeline.ts`, `timelineService.ts`, `DeathTimeline.tsx`, `github.ts` | M |
| 3 **R** | Ecosystem Intelligence, **including the shared dependency engine and the `package.json`/`requirements.txt` parsers**, because the report's dependency health needs them. Steps 15 to 18 then extend this engine instead of building it. | `depsDev.ts`, `osv.ts`, `npmDownloads.ts`, `ecosystemFacts.ts`, `triage.ts`, `manifest/*`, `EcosystemRecord.tsx` | L |
| 4 | Community Resurrection Intelligence | `communityFixes.ts`, `communityService.ts`, `CommunityFixes.tsx` | M |
| 6 **R** | Living Alternatives Finder, **moved before step 5** so the recovery plan can cite verified alternatives | `alternativesCompare.ts`, `alternativesService.ts`, `AlternativesCompare.tsx` | M |
| 5 | AI Resurrection Architect (on demand, evidence IDs, Critical to Low priorities) | `evidence.ts`, `recoveryPlan.ts`, `recoveryPrompt.ts`, `recoveryPlanService.ts`, `RecoveryPlan.tsx` | L |
| 7 | Clinical Mode and Coroner Mode visuals, mode switch, no flicker | `clinical.ts`, `voiceMode.ts`, `ModeToggle.tsx`, `globals.css`, `layout.tsx` | M |
| 8 | Markdown and JSON exports, Export Center | `exports/*`, `ExportCenter.tsx`, `resurrect.ts` | S |
| 9 | Full testing pass for Phase 1, README update, sample reports regenerated | | S |

### Phase 2: Resurrection Simulator

| # | Step | Notes |
| --- | --- | --- |
| 10 | Scenario interface | Checkboxes for each scenario, current vs hypothetical side by side, labelled "Hypothetical" |
| 11 | Deterministic calculations | Each scenario changes named inputs, then the **existing** `revivalScore()` and `classifyStatus()` are rerun on a copy. Example: "Repair CI" sets CI to passing (+5 or +10 points); "Adopt an active fork" uses the fork's last push for activity. Dependency scenarios change the ecosystem risk count, which is shown separately because it is not part of the score. |
| 12 | Risk comparison | Remaining risks listed from evidence that the scenario does not touch |
| 13 | Scenario tests | Property tests listed in section I |

### Phase 3: Dependency check-up

| # | Step | Notes |
| --- | --- | --- |
| 14 | `/checkup` page, link from home | Same design system and mode switch |
| 15 | Manifest parsing: add `package-lock.json` and `pyproject.toml` (PEP 621 + Poetry), dev dependencies, comments, `-r` includes (inline content only, never fetched) | Needs a TOML parser |
| 16 | deps.dev + OSV | Extends step 3 |
| 17 | npm downloads | Extends step 3 |
| 18 | Five classifications and five verdicts in the UI | `triage.ts` from step 3 |
| 19 | NDJSON streaming | `streamHandler.ts`, `ndjson.ts`, events `start`, `package`, `done`, `error` |
| 20 | Deep GitHub checks | Top 10 by risk; without a token, fast checks still run and deep checks show "unavailable" |
| 21 | GitHub URL intake | Root manifest via contents API |
| 22 | Share link and TRIAGE.md | `scanHash.ts`, `triageMd.ts` |
| 23 | Full testing | |

### Phase 4: Final product

| # | Step | Who |
| --- | --- | --- |
| 24 | UI/UX polish, in-page report navigation | Kiro, reviewed by `ui-reviewer` |
| 25 | Responsive testing | Kiro (method per Open decision 3) |
| 26 | Accessibility testing | Kiro (axe + keyboard) |
| 27 | Security review | Kiro with `security-reviewer`, findings fixed |
| 28 | Performance measurement and fixes | Kiro |
| 29 | Production deployment | **You** (Vercel account), with a checklist from Kiro |
| 30 | Submission: README, `HACKATHON_READINESS.md`, Kiro write-up | Kiro drafts after reading the **official Kiroween 2026 rules**; the demo video is **yours** |

Per feature, the workflow is: spec, explain, list files, implement, run tests, fix, update docs, report done and remaining work.

## Open decisions (need your answer)

For the hackathon plan, these three were answered by the project owner on 2026-12-01:

- **H1. Hackathon plan and cut list:** approved.
- **H2. Originality:** no Séance code was written before October 30, 2026. The only pre-existing work to disclose is the `tj/co` port in `case-studies/co-revived`.
- **H3. Rules page:** the owner checked it; Milestone 3 covers the requirements.

The decisions below apply to the full roadmap after the hackathon:

1. **Staged report loading** (section F.1). Recommended: yes.
2. **Order changes 1a, 3 and 6** (section J). Recommended: yes.
3. **New dependencies:**
   - `semver`: resolve npm version ranges. Recommended.
   - `smol-toml`: parse `pyproject.toml`. Recommended.
   - ESLint with `eslint-config-next`: the prompt asks for linting and none exists. Recommended.
   - Playwright: automated mobile layout tests. Optional; the alternative is a documented manual check at 375 px and 1280 px.
4. **Modes and themes:** keep the existing light/dark switch in both modes (two independent switches), or make Coroner Mode always dark? Recommended: two independent switches, so nothing that works today is removed.
5. **Simulator, "Improve test coverage":** Séance does not measure test coverage. Recommended: keep the scenario but show "not measured, no effect on the score" instead of inventing a number.
6. **Steering edits** in section G.1. Recommended: approve as written.

## Status on 2026-12-01 (end of the build)

| Milestone | State |
| --- | --- |
| M1 steering, agents, community fixes, recovery plan | Done and committed. |
| M2.1 Ecosystem record | Done and committed. Checked against deps.dev's real answers. |
| M2.2 Death timeline | Done and committed, from data already on the page. No release history. |
| M2.3 Living alternatives comparison | **Cut.** It needs a GitHub call per alternative and adds risk before the deadline. |
| M2.4 Resurrection simulator | Done and committed. |
| M2.5 `/checkup` | **Cut.** It would also break the "two pages" rule in `product.md`. |
| M3 compliance | Done: README, third-party disclosure, `docs/KIRO_WRITEUP.md`, `docs/DEVPOST.md`, `HACKATHON_READINESS.md`. |
| M4 deploy and test | Needs you: Vercel, GitHub token, smoke tests. See `HACKATHON_READINESS.md`. |
| M5 submit | Needs you: video and Devpost. |

## Status on 2026-12-03: the Rebirth page
Added on the last day before the feature freeze, at the owner's request: `/rebirth` (spec `.kiro/specs/rebirth-prompt`). One repository in, a Markdown prompt for an external AI agent out, plus a workflow map. It adds no API route: it reads the existing `POST /api/vitals` and `POST /api/report/dependencies`. It adds no database, account, background job or npm package, and it makes no AI call. The prompt states the repository's GitHub facts, activity numbers, a README excerpt, recent issue titles and the package names from the root dependency file, with text written by strangers fenced and marked as untrusted. The map shows real values only in stages 1 to 3, and the stages the external AI does stay a plan. The Rebirth page reads no source code or folder tree. The report's code study (`.kiro/specs/code-study`, Standard, Deep and Extensive modes, up to 12, 30 and 50 files) is built, and an AI asset inventory whose citations code checks is left as future work. The suite is 2,666 tests in 154 files, and `npm run lint` reports 0 errors.
