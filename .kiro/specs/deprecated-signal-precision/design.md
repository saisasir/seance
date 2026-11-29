# Design: Deprecated signal precision

## Changes

| File | Change |
| --- | --- |
| `src/lib/readmeSignal.ts` | The deprecated regex uses whole-project phrases only. The bare words "deprecated" and "archived" are gone. |
| `src/lib/status.ts` | `deprecated` is dead only when the last human commit is more than 365 days ago or missing. Otherwise the repository falls through to `alive` with a "deprecated, but still active" reason. |
| `src/lib/autopsyChecks.ts` | `applyStatusRules(autopsy, vitals)` takes the VitalSigns instead of the status. New: `isBackedItem`, `aliveProblems`, `ALIVE_NO_PROBLEMS`. |
| `src/lib/autopsyPrompt.ts` | Alive rules in the system prompt and in the user message's status note. `causeOfDeath` and `whatBrokeIt` descriptions depend on the status. |
| `src/server/autopsyService.ts` | Passes the VitalSigns to `applyStatusRules`. |
| UI | No change. `DeathCertificate` already shows the last human commit under "Last pulse" or "Resting since" for alive and complete, and the analyst's time of death only for dead. A new test pins this. |

No schema change.

## README signal

```
DEPRECATED = whole words, case-insensitive, any whitespace between words:
  no longer maintained | not maintained | unmaintained | end of life | end-of-life
  | this (project|repository|package|library|repo) is deprecated
  | project is archived | repository is archived
```

"This project is not deprecated" does not match, because the phrase needs "is deprecated" with nothing in between. No negation guard is needed for these phrases. The readme-signal-precision negation guard is unchanged and still only applies to maintenance-positive phrases.

## Status

```
deprecatedAndQuiet = readmeSignal === "deprecated" && staleFor(daysSinceLastRealCommit, 365, strict)   // null or > 365
```

- `deprecatedAndQuiet` pushes the existing dead reason.
- Otherwise a deprecated README pushes nothing in the dead list, so a recent commit reaches the alive branch, which adds the reason "The README says the project is deprecated, but there was a human commit within the last year, so the project is still active." This is the same shape as the moved rule.
- Archived still pushes a dead reason whatever the commits say. With a recent commit, an archived and deprecated repository lists only the archived reason.
- Decay needs 730 or more quiet days, so it cannot apply with a recent commit. The no-backlog guard still excludes `deprecated`, which only means decay may add reasons next to a deprecated README that is already dead.

## whatBrokeIt checks

`applyStatusRules(autopsy, vitals)`:

| Status | Result |
| --- | --- |
| complete | `[NOTHING_BROKEN]`, as before |
| alive | the model's list if every item passes `isBackedItem`, otherwise `aliveProblems(vitals)` |
| dead | unchanged |

`isBackedItem(item, vitals)` reads every number in the item (digits, with thousands commas removed). Each number must be one of `backlog.openIssues`, `backlog.openPullRequests`, `metadata.openIssuesAndPullRequests`, `backlog.daysSinceOldestOpenPullRequest`, `samples.issues`, or within 1 point of `percentUnansweredIssues`. The item must also cite at least one such number, or mention the license when `hasLicense` is false.

`aliveProblems(vitals)` builds, in order and only when they apply:

| Fact | Item |
| --- | --- |
| open issues > 0 | "6 open issues." ("Up to 50 open issues." when the pull request list hit 100, because the issue count is then an upper bound) |
| open pull requests > 0 | "1 open pull request, the oldest waiting 20 days." ("At least 100 ..." when the list hit 100) |
| unanswered share > 0 | "No reply on 25% of the 4 most recent issues." |
| no license | "GitHub found no license, so the terms for reuse are unclear." |
| none of these | "No problems show in the data. Nothing is waiting for an answer, and the project has a license." |

These lines are plain, like the status reasons and `NOTHING_BROKEN`, because they are data.

## Prompt

The system prompt's alive rule now says: do not write a cause of death or invent problems, explain why the project looks active, set `timeOfDeath.date` to "unknown", and list only problems backed by the backlog, the unanswered share, or a missing license. The user message repeats the first three for an alive repository:

```
- Status: alive. Do not write a cause of death or invent problems. Explain why the project looks active, using statusReasons, and set timeOfDeath.date to "unknown".
```

Dead and complete keep "- Status: X. Explain why, using statusReasons."

## Tests

Test-first. Before the code change, 41 of the new tests failed for the expected reasons: the claude-code sentence gave `deprecated`, a deprecated README with a recent commit gave `dead`, `aliveProblems` and `isBackedItem` did not exist, and the prompt had no alive note.

| Property | File |
| --- | --- |
| P1, P2, P4 | `src/lib/status.deprecated.test.ts` |
| P3 | `src/lib/readmeSignal.deprecated.test.ts` |
| P5 | `src/lib/autopsyChecks.alive.test.ts` |

Other new tests: `src/lib/vitals.deprecated.test.ts` (the claude-code README through `computeVitalSigns`, fixture in `test/claudeCodeReadme.ts`), the alive status notes in `src/lib/autopsyPrompt.test.ts`, and one alive header test in `src/components/DeathCertificate.status.test.tsx`.

Each property was checked once by breaking the code on purpose, with the files restored byte for byte afterwards (SHA-256 compared):

| Deliberate bug | Result |
| --- | --- |
| The bare word "deprecated" counts again | caught (11 failures, including P3) |
| A deprecated README is dead whatever the commits | caught (11 failures, including P1) |
| A deprecated README needs two quiet years, not one | caught (2 failures, including P4) |
| A commit in the last 30 days overrides archived | caught (4 failures, including P1 and P2) |
| An alive list is kept when any item, not every item, is backed | caught (3 failures, including P5) |

## Limits

- Whole-project phrases outside the list are missed. *(signal-depth added "The project is deprecated", "This crate is deprecated", "This project is now deprecated", and four more.)*
- `isBackedItem` checks numbers, not meaning. "6 open issues, and the build is broken" passes when there are 6 open issues, because the words around the number are not checked. It stops invented numbers and claims without numbers, not every misreading.
- The model's alive `timeOfDeath` is not forced to "unknown" by code. The report page never shows it for alive or complete, and RESURRECT.md does not include it.
