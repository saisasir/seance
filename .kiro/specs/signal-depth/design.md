# Design: Signal depth

## Flow

```
POST /api/autopsy
  -> per-IP limiter -> autopsy cache -> daily cap (503 before GitHub, unchanged)
  -> GitHub: the original 6 requests (allSettled, fixed error order)
             + releases/latest, closed pulls      (parallel, fail-soft)
             + actions/runs on default_branch     (after the repo answers, fail-soft)
  -> computeVitalSigns: derived signals -> classifyStatus (status, reasons, evidence, strength) -> score
  -> AI: ok        -> checks -> report { autopsy, aiAvailable: true }   (cached)
         failed    -> report { autopsy: null, aiAvailable: false, aiFailure: { reason } }   (not cached)
         daily cap -> DAILY_LIMIT
  GitHub failed or DAILY_LIMIT for an example repo -> saved example report
```

## Changes

| File | Change |
| --- | --- |
| `src/lib/schemas.ts` | `OPTIONAL_SIGNALS`; release, closed-pull-request, and workflow-run schemas; `state` on issues; the new VitalSigns fields; the seven-part breakdown. |
| `src/server/github.ts` | `optional()` fail-soft helper and the three requests. `RepoSnapshot` gains `release`, `closedPulls`, `ciRuns`, `unavailable`. Optional `log`. |
| `src/lib/vitals.ts` | `issueCloseRate`, `isBotUser`, `lastHumanMerge`, `distinctContributors`, `commitTrendFrom`, `ciStatusFrom`; wires the new fields. |
| `src/lib/status.ts` | Rewritten: `freshestActivity`, decay signals, `classifyStatus` (evidence first), `rateEvidence`. |
| `src/lib/score.ts` | Seven parts: `activityPoints`, `issuePoints` (responsiveness plus close rate), `forkPoints`, `ciPoints`. |
| `src/lib/readmeSignal.ts` | Seven more whole-project phrases. |
| `src/lib/errors.ts` | `AI_FAILURE_REASONS`, per-reason messages, `EngineError.aiReason`, `reason` in the JSON. |
| `src/server/anthropic.ts`, `gemini.ts` | `AnthropicError.billing`, set from `BILLING_MESSAGE` on the error message, which is then dropped. |
| `src/server/aiFailure.ts` | `aiFailureReason(e)`: the total mapping. |
| `src/server/autopsyService.ts` | Report without the coroner's notes when only the AI fails, not cached. Saved examples only for GitHub failures and the daily cap. |
| `src/lib/report.ts` | `autopsy` nullable, `aiAvailable`, `aiFailure`, a cross-field check, and `reason` in `apiErrorSchema`. |
| `src/lib/sampleReports/index.ts`, `scripts/generate-samples.ts` | A saved example must have the coroner's notes. |
| `src/lib/autopsyChecks.ts`, `autopsyPrompt.ts` | New numbers back alive problems; release and merge dates are allowed death dates; the prompt explains activity, evidence, and named warning signs. |
| `src/lib/copy.ts` | Score labels, `SCORE_LIMITS_NOTE`, `ACTIVITY_SOURCE_TEXT`, evidence labels and directions, `AI_REASON_COPY`, the "signals" section and its ghost line. |
| `src/components/*` | `StatusEvidence` (new); evidence badge, hidden AI sections, and the disabled download in `DeathCertificate`; six new rows in `VitalSignsList`; Activity source and limits note in `ScoreBreakdown`; notice in `ReportNotices`; `aiReason` in `ErrorScreen`, `reportApi`, `ReportView`. |
| `src/lib/benchmark.ts`, `benchmark/run.ts` | Evidence and source columns. |

## GitHub requests

`optional(signal, path, read)` wraps `get()`. Any `GitHubError` (raised by `get` for network errors, timeouts, and bad redirects, by `fail` for non-OK statuses, and by `parseJson` for malformed bodies) becomes `null` plus one log line `github: {signal} unavailable code={code} status={status}`. Any other error is a bug and is thrown, so nothing is swallowed silently.

The CI request is `repoP.then(...)`. If the repository request fails, the snapshot fails anyway, so CI resolves to null and is never sent. The optional promises are awaited after the original six are checked, so they never change which error is reported.

Checked against the live API on 2026-11-29: zenazn/goji has `total_count: 0` runs (CI unknown), douglascrockford/JSON-js answers 404 on `/releases/latest` (no release), and jaredreich/pell answers 404 on its pull request list (none). All three are facts, not unavailable signals.

## Status

```
activity = freshest(commit, release, merged-pr)          ties: commit, then release
decay    = README (one) + backlog + CI failing + long silence     each computed always
archived                          -> dead: archived reason (+ decay reasons when quiet)
activity <= 365                   -> alive: activity reason (+ commit line when the source is not a commit, + README note)
decay >= 2 and some backlog       -> dead: quiet line + decay reasons
otherwise                         -> complete: quiet line (nothing / one warning / n warnings but nothing waiting) + warnings + backlog line
```

Decay signals are computed whatever the status, so the evidence list shows them as "decay" even on an alive repository. They only count for the status when the repository is quiet. Long silence implies quiet.

## Evidence

The list is fixed: archived, last commit, last release, last merged pull request, CI, contributors, commit trend, unanswered issues, open pull requests, README, long silence (only when it holds), license, close rate. Every value is built from numbers and fixed words. The README item says "says the project is deprecated", "mentions a move", "asks for a new maintainer", or "no warning phrase", never README text.

`rateEvidence` counts agreeing and disagreeing signals as in Requirement 2.6. The note reads, for example, "5 signals support this status, 1 points the other way, and the samples hit their size limits, so the picture may be incomplete."

### Live check of the rating rule

The first rule ("low" whenever a sample limit is hit and anything disagrees) rated every large active repository "low". The 30-issue sample and the 100-open-pull-request page are full for most popular repositories:

| Repository | For | Against | First rule | Final rule |
| --- | --- | --- | --- | --- |
| vercel/next.js | 5 | 1 | low | medium |
| facebook/react | 5 | 2 | low | medium |
| anthropics/claude-code | 5 | 2 | low | medium |
| zenazn/goji (complete) | 5 | 1 | low | medium |

A full sample really does weaken a disagreement, so the rating is capped below "high", but it is not a reason to call clear evidence weak. See resolved conflict 4.

## Score

`revivalScore({ daysSinceLastActivity, percentUnansweredIssues, issueCloseRate, activeForkCount, hasLicense, archived, backlog, ciStatus }, status)`. The `recency` key is now `activity`. `ScoreBreakdown` reads `vitals.activitySource` to label the Activity part.

## AI failures

```
missing_key, http 401/403            -> KEY_MISSING
http 429/503/529                     -> QUOTA        (checked before the billing flag)
http 402, or billing flag            -> BILLING
timeout, network                     -> TIMEOUT
refusal                              -> REFUSED
bad_response, other http, bad output -> BAD_ANSWER
daily_limit                          -> handled before mapping as DAILY_LIMIT
```

`BILLING_MESSAGE = /credit balance|billing/i` runs inside the provider clients on the parsed error message. Only the boolean leaves the client. The generator logs `autopsy: AI {failure} reason={reason} status={status} type={type}`: the reason word, the HTTP status, and the provider's error type, never its message.

## Tests

Written before the code for each task, then run on the old code:

| Task | New tests | Failed before the change |
| --- | --- | --- |
| GitHub requests | `github.optional.test.ts` | 11 of 13 |
| README phrases | `readmeSignal.deprecated.test.ts` (signal-depth block) | 8 |
| Backed numbers and allowed dates | `autopsyChecks.alive.test.ts` (signal-depth block) | 2 |
| Prompt | `autopsyPrompt.test.ts` (signal-depth block) | 2 |

| Property | File |
| --- | --- |
| P1, P2, P3, P4, P9 | `src/lib/status.signalDepth.test.ts` |
| P5, P6 | `src/lib/score.property.test.ts` |
| P7 | `src/server/github.optional.test.ts` |
| P8 | `src/lib/vitals.signalDepth.test.ts` |
| P10 | `src/lib/readmeSignal.deprecated.test.ts` |
| P11 | `src/server/aiFailure.test.ts` |

Deliberate-bug checks, one at a time, with `status.ts` restored byte for byte (SHA-256 compared) after each:

| Deliberate bug | Result |
| --- | --- |
| P2: only human commits count as activity | caught (4 failures, including P2 and P3) |
| P3: one decay signal is enough for dead | caught (6 failures, including P3 and P4) |
| P4: a README phrase counts as two decay signals | caught (4 failures, including P3 and P4) |
| P5: the oldest date is used instead of the freshest | **not caught at first**: 9 of 9 passed |
| P5, after strengthening the test | caught (2 failures, both P5 properties) |

The P5 property only rarely filled a missing date with an old one, so the bug slipped through. A second P5 property now always adds a date, however old, and the first one runs 500 cases.

## Limits

- **Samples.** 100 commits, 30 issues, 100 open and 30 closed pull requests, 5 CI runs. Long histories, busy trackers, and repositories that run many workflows are undercounted. The evidence note says when a limit was hit.
- **CI is only GitHub Actions.** Projects on other CI services show "unknown" (5 of 10 points), never "failing".
- **Releases count only when published on GitHub.** Projects that tag without releases, or publish only to a package registry, get no release activity.
- **Long silence needs a trend.** A repository quiet for 730+ days almost always has an unknown or declining trend and at most one contributor, so long silence is close to "no activity for two years". That is intended: it is one signal, and a second is still needed for dead.
- **Merges by maintainers of bot pull requests do not count**, even when a person reviewed them.
- **Evidence directions are fixed rules**, not a weighing of how much each signal matters.
- **A report without notes is not cached**, so a repository whose AI step keeps failing asks the AI again on every visit, within the daily cap.
- **Request budget.** About 9 GitHub requests per report. Without a token, GitHub's 60 per hour covers about 6 reports.
