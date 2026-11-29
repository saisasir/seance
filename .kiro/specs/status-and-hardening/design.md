# Design: Séance status and hardening

## Flow

```
POST /api/autopsy
  -> per-IP limiter (unchanged)
  -> parse URL -> autopsy cache
  -> daily cap exhausted?  -> DAILY_LIMIT (no GitHub calls)
  -> vitals service: 6 GitHub requests, redirects followed by hand
       (+ 3 fail-soft requests since signal-depth: latest release, closed pulls, CI runs)
       computeVitalSigns: bot filter, README signal, backlog, classifyStatus, score
  -> AI generator (each call goes through withDailyCap)
  -> checks: checkTimeOfDeath -> applyStatusRules(autopsy, vitals) -> AlternativesVerifier (<= 3 searches)
  -> reportSchema -> cache
  any failure for an example repo -> saved example report
```

## New modules

| File | Kind | Responsibility |
| --- | --- | --- |
| `src/lib/status.ts` | pure | `classifyStatus(signals)`, the rules in Requirement 1.2. |
| `src/lib/readmeSignal.ts` | pure | `detectReadmeSignal`, `readmeMovedTo`, `readmeProse` (first 2,000 characters, code removed). |
| `src/lib/autopsyChecks.ts` | pure | `allowedDeathDates`, `checkTimeOfDeath`, `applyStatusRules`. After deprecated-signal-precision, `applyStatusRules` takes the VitalSigns, and also `isBackedItem` and `aliveProblems` check an alive report's `whatBrokeIt`. |
| `src/lib/alternatives.ts` | pure | `searchQueryFor`, `pickMatch`, `finalizeAlternatives`. |
| `src/lib/dailyCap.ts` | pure | `DailyCounter` with an injected clock. |
| `src/lib/sampleReports/` | data | One JSON file per example, plus `index.ts` that validates them. |
| `src/lib/benchmark.ts` | pure | `repos.json` schema and the table formatter. |
| `src/server/alternativesVerifier.ts` | network | One GitHub search per alternative, in parallel. |
| `src/server/engine.ts` | wiring | `createEngine({ env, fetch, savedReports? })`, shared by the routes and the scripts. |
| `src/server/health.ts`, `src/app/api/health/route.ts` | network | `GET /api/health`. |
| `scripts/generate-samples.ts`, `benchmark/run.ts` | scripts | Run with `npm run samples` and `npm run benchmark` (tsx with the `react-server` condition, so `server-only` resolves to its empty module). |

## Status classification

`computeVitalSigns` builds the signals:

| Signal | Source |
| --- | --- |
| `daysSinceLastRealCommit` | Latest committer date among non-bot commits in the 100-commit sample. `null` when there is none. |
| `openIssueCount` | `open_issues_count - openPullRequests`, never below 0. An upper bound when the PR page is full. |
| `openPullRequestCount`, `daysSinceOldestOpenPullRequest` | `GET /pulls?state=open&sort=created&direction=asc&per_page=100`. A 404 means pull requests are disabled, so both signals are 0 and `null`. |
| `percentUnansweredIssues`, `issuesSampled` | Unchanged: up to 30 recent issues in any state. |
| `readmeSignal`, `movedTo` | `detectReadmeSignal` and `readmeMovedTo` on the stored README (at most 6,000 characters). Weak move phrases ("superseded by", "replaced by", "use X instead") are cancelled by a non-negated maintenance-positive phrase, and a moved README alone does not make a repository with a human commit in the last 365 days dead. See `.kiro/specs/readme-signal-precision`. Deprecated phrases name the whole project ("this project is deprecated", "no longer maintained"), so "Installation via npm is deprecated" gives `none`, and a deprecated README alone does not make a repository with a human commit in the last 365 days dead. See `.kiro/specs/deprecated-signal-precision`. |
| `archived`, `stars`, `forks` | Repo metadata. |

*(Changed by signal-depth.)* `classifyStatus` is now evidence first: archived, then activity within 365 days (commit, release, or human merge), then two or more decay signals (README, backlog, failing CI, long silence) for dead. New signals: `daysSinceLastRelease`, `daysSinceLastMergedPullRequest`, `ciStatus`, `commitTrend`, `distinctContributors12m`, `issueCloseRate`, `sampleLimitHit`, `unavailableSignals`. It also returns `statusEvidence`, `evidenceStrength`, and `evidenceNote`. See `.kiro/specs/signal-depth/design.md`. The text below describes the rules before that change.

The no-backlog guard (rule 3) is checked before the decay and seeking-maintainer rules. The no-backlog case is exact, because `open_issues_count` is 0 only when there are no open issues and no open pull requests.

Reasons are fixed sentences built from numbers. They never contain README text, so they can go into the trusted part of the prompt.

## Score

*(Changed by signal-depth: seven parts. `recency` became `activity` (same steps, from the freshest activity), issues are 12 plus 8 for the close rate, forks and not archived are 10, and CI adds 10.)* `revivalScore(inputs, status?)`, with recency at 25/19/13/6/0 and no backlog at 15/10/5/0 on GitHub's `open_issues_count`. The recency steps scale the old 40/30/20/10 by 25/40 and round, so the shape of the curve doesn't change. The label is `revivalLabel(score, status)`.

## Bot commits

`isBotCommit(c)`: `c.author.type === "Bot"`, or the login ends with `[bot]` (case-insensitive). When the commit has no linked account (`author: null`), the git author name is checked. The dependency-message rule in the brief only applies to commits that are already bot commits, so it needs no code.

## Redirects

`get()` in `src/server/github.ts` sends every request with `redirect: "manual"`. On 301, 302, 303, 307, or 308 it cancels the body, resolves `Location` against the current URL, and follows only when the origin is the API's. It follows at most 3 hops, and one 10-second timeout covers the whole chain. Verified on 2026-11-28: `GET /repos/zeit/next.js` answers 301 to `/repositories/70107786`, and the followed response has `full_name: "vercel/next.js"`.

The canonical owner and repo come from `full_name`. `renamedFrom` is set when the requested name differs, ignoring case. Caches stay keyed by the requested name, so a later request for the new name doesn't get a "renamed" note.

## Forks

`gitHubRepoSchema` reads `fork`, `parent.full_name`, and `source.full_name`. GitHub includes them only in the single-repository response, which is the one Séance calls. Both names pass the `owner/repo` safe-character check. The prompt gets only `isFork`.

## Date check

`allowedDeathDates` is the UTC `YYYY-MM-DD` of `lastRealCommitDate` and of `metadata.pushedAt`. `checkTimeOfDeath` keeps an allowed date or `unknown`. Any other date becomes `unknown`, the reason is replaced with a fixed sentence, and a fixed evidence note is added. Neither the reason nor the note repeats the rejected date. The prompt lists the allowed dates. The prose fields are not scanned for dates (see Limits).

## Alternatives check

| Model gave | Query | Match | Stars needed |
| --- | --- | --- | --- |
| valid `repo` slug | `repo:{owner}/{name}` | `full_name` equals the slug, ignoring case | 1,000 |
| no usable slug | `{cleaned name} in:name fork:false archived:false`, sorted by stars | same name after removing case and punctuation | 5,000 |

The match must also be public, not a fork, and not archived. A name is cleaned to letters, digits, spaces, `.`, `_`, and `-`, so it cannot add search qualifiers. GitHub answers 422 to a `repo:` query for a repository that does not exist, which counts as no results (verified on 2026-11-28). A `GitHubError` from search marks that alternative unverified. Any other error is a bug and is thrown. The URL shown is the search result's `html_url`, validated as `https://github.com/{owner}/{repo}`.

## Daily cap

`DailyCounter(limit, now)` counts uses per UTC day (`floor(ms / 86,400,000)`). It resets when the day moves forward. When the clock moves back to an earlier day, it refuses, so no day can go over the limit. `withDailyCap(client, cap)` consumes one use before every Anthropic request. The service calls `cap.exhausted()` before GitHub. `DAILY_LIMIT` is 503 with `Retry-After` set to the seconds until UTC midnight. The cap is per server instance: with N serverless instances, the real ceiling is N × `DAILY_AI_LIMIT`.

## Saved example reports

Each file is `{ "notGenerated": true }` or `{ savedAt, report }`. `index.ts` imports the three files and validates each one with `savedReportFileSchema` when it is read. An invalid file serves nothing, and a test fails on it. The service serves a saved report for any failure inside `live()`. It doesn't cache it, so the next request tries live again. The script builds its engine without saved reports, so a failure can never be saved as a sample.

## Health

`createHealthHandler({ env })` returns `{ ok: true, githubAuth: Boolean(GITHUB_TOKEN) }` with `Cache-Control: no-store`. `warnIfGitHubTokenMissing` logs once per instance, in production only, when the instance starts and again on the first health check. It never logs the value.

## Correctness properties

| Property | Test file |
| --- | --- |
| P1-P4 | `src/lib/status.test.ts` |
| P5 | `src/lib/score.property.test.ts` |
| P6 | `src/lib/vitals.property.hardening.test.ts` |
| P7 | `src/lib/autopsyChecks.test.ts` (includes near-miss dates) |
| P8 | `src/lib/alternatives.test.ts` |
| P9 | `src/lib/readmeSignal.test.ts` |
| P10 | `src/lib/dailyCap.test.ts` |

Each property was checked once by breaking the code on purpose (guard removed, bot filter weakened, same-year date accepted, not-found alternative kept, scan limit +50, cap off by one). All six broken versions failed their property, and each fix was reverted.

## Limits

- **Loose README phrases:** "moved to", "archived", and "deprecated" are common in healthy READMEs ("the docs moved to the wiki"). The 2,000-character limit and the code stripping reduce this but don't remove it. After readme-signal-precision, "superseded by", "replaced by" and "use X instead" are cancelled by a maintenance-positive phrase, and a moved README can no longer make a repository with a recent human commit dead. After deprecated-signal-precision, "deprecated" and "archived" count only in whole-project phrases, and a deprecated README can no longer override a human commit from the last 365 days. After signal-depth, no README phrase decides a status alone: a quiet repository needs a second decay signal, and "The project is deprecated" and "This crate is deprecated" are now on the list. What remains: whole-project phrases outside the list are still missed, and a README phrase plus long silence (two quiet years) is enough for dead when something is waiting. Run the benchmark before trusting it.
- **Bot-only samples:** a sample of 100 bot commits gives `daysSinceLastRealCommit: null`, which counts as stale.
- **Invented dates in prose:** only `timeOfDeath.date` is checked. Prose fields could still mention an invented date.
- **Per-instance state:** the cache, the limiter, and the daily cap are per server instance.
