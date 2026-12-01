# Requirements: Signal depth

## Introduction

Status relied mostly on commit dates and README phrases. Projects that ship releases or merge pull requests without many commits could look dead, README keywords could misfire, the user could not see how sure Séance was, and every AI failure gave the same vague message.

Principle: code decides facts and status. Keywords are weak evidence and never decide a status alone. The AI only explains.

This feature extends `.kiro/specs/status-and-hardening`, `.kiro/specs/readme-signal-precision`, and `.kiro/specs/deprecated-signal-precision`. It adds no accounts, no database, and no background jobs. Every test mocks GitHub and the AI provider.

## Glossary

- **Optional request**: one of the three requests added here (latest release, recently closed pull requests, CI runs). It never fails the report.
- **Freshest activity**: the smallest of `daysSinceLastRealCommit`, `daysSinceLastRelease`, and `daysSinceLastMergedPullRequest`, ignoring nulls.
- **Quiet**: no freshest activity, or freshest activity more than 365 days ago.
- **Decay signal**: one of the four kinds in Requirement 2.1c. Each counts at most once.
- **Unavailable signal**: an optional request that GitHub did not answer usably. A 404 that means "none" (no releases, pull requests or Actions turned off) is a fact, not unavailable.
- **Sample limit**: the 100-commit, 30-issue, or 100-open-pull-request limit was reached.

## Resolved conflicts

1. **"Two new requests" vs. three listed.** The brief says two and lists three. All three are built, so a report makes about 9 GitHub requests instead of 6.
2. **Release date.** GitHub documents `created_at` on `/releases/latest` as the date of the commit the release points to. The release date is `published_at`. A release without `published_at` gives no date.
3. **CI "failed".** Only `failure`, `timed_out`, and `startup_failure` count as failed, and only `success` as passed. `cancelled`, `skipped`, `neutral`, and other conclusions count as neither and are skipped, so cancelling a job cannot make CI look broken. "Failing" means the two latest runs that passed or failed both failed.
4. **Evidence strength with full samples.** Requirement 2.6 as first written made any report "low" when a sample limit was hit and any signal disagreed. On the live benchmark the 30-issue and 100-pull-request samples are full for almost every repository, so that rated vercel/next.js, facebook/react, and anthropics/claude-code "low" with 5 signals for and 1 or 2 against. Resolved: a sample limit (or an unavailable signal) with disagreement caps the rating at "medium", never "high" (P9 holds). "Low" is for fewer than 2 agreeing signals, or as many against as for.
5. **AI failure vs. saved example.** Requirement 5.2 keeps the saved-example fallback, and Requirement 5.3 shows live numbers when only the AI fails. Resolved at first: live numbers win when GitHub answered. **Changed on 2026-12-01 for the three example graves only:** their saved report is served when the AI fails, because a demo must not end on a page with no notes. Every other repository still gets the live numbers. A saved example is served only when GitHub fails or the daily AI budget is used up (503 before any GitHub call, unchanged).
6. **AI-only sections.** Requirement 5.3 lists cause, purpose, steps, and alternatives. "What broke it" and the analyst's "Evidence" also come only from the AI, so they are hidden too. The status evidence list (Requirement 2.5) and a link to the repository stay.
7. **Bots in merged pull requests.** Merges of pull requests opened by a bot (type `Bot`, or a login ending in `[bot]`) do not count as activity, the same rule as bot commits.

## Group 1: New signals

### Requirement 1.1: Optional requests

1. THE GitHub client SHALL request `GET /repos/{o}/{r}/releases/latest`, `GET /repos/{o}/{r}/pulls?state=closed&sort=updated&direction=desc&per_page=30`, and `GET /repos/{o}/{r}/actions/runs?branch={default_branch}&status=completed&per_page=5`, with the existing 10-second timeout and redirect rules.
2. THE release and closed-pull-request requests SHALL run in parallel with the original six. THE CI request SHALL start as soon as the repository request answers, because it needs `default_branch`.
3. WHEN an optional request answers with any 4xx or 5xx (other than the 404s below), a network error, a timeout, a redirect it may not follow, or a malformed body THEN its signal SHALL be null, its name SHALL be added to `unavailableSignals`, the report SHALL NOT fail, and THE client SHALL log one line with the signal name, error code, and status, and nothing else.
4. WHEN `/releases/latest` answers 404 THEN there is no release. WHEN closed pull requests or Actions answer 404 THEN there are none. None of these is unavailable.
5. THE errors of the original six requests and their fixed reporting order SHALL NOT change.
6. THE client SHALL keep only CI runs whose `head_branch` is the default branch, even though the query filters by branch.

### Requirement 1.2: Derived signals

1. `distinctContributors12m` SHALL be the number of distinct human commit authors (GitHub login, or git author name without a linked account, ignoring case) in the last 365 days of the commit sample.
2. `commitTrend` SHALL compare human commits in the last 12 months with the 12 months before. It SHALL be "unknown" WHEN the sample hit 100 commits and its oldest commit is newer than 24 months, OR WHEN both windows together hold fewer than 3 human commits. OTHERWISE "growing" WHEN the last window has at least 1.25 times the earlier one, "declining" WHEN at most 0.75 times, and "steady" otherwise.
3. `issueCloseRate` SHALL be closed sampled issues divided by sampled issues, times 100. It SHALL be null with fewer than 5 sampled issues, or WHEN GitHub left out an issue's state.

### Requirement 1.3: New VitalSigns fields

1. VitalSigns SHALL add: `lastReleaseDate`, `daysSinceLastRelease`, `lastMergedPullRequestDate`, `daysSinceLastMergedPullRequest`, `ciStatus` ("passing" | "failing" | "unknown"), `distinctContributors12m`, `commitTrend`, `issueCloseRate`, `activitySource` ("commit" | "release" | "merged-pr" | "none", never null), `daysSinceLastActivity`, `unavailableSignals`, `statusEvidence`, `evidenceStrength`, `evidenceNote`, and `samples.closedPullRequests`.
2. `ciStatus` SHALL be "passing" WHEN the latest run that passed or failed succeeded, "failing" WHEN the two latest such runs both failed, and "unknown" otherwise, including when there are no runs.

### Requirement 1.4: Freshest activity

1. THE freshest activity SHALL be the smallest of the three day counts. Ties go to the commit, then the release.
2. Bot commits and merges of bot pull requests SHALL be ignored.

## Group 2: Status rules

### Requirement 2.1: Rules, in order

1. WHEN the repository is archived THEN dead, whatever the other signals say.
2. WHEN the freshest activity is within 365 days THEN alive, with a reason that names the source.
3. OTHERWISE the repository is quiet. It SHALL be dead only WHEN at least two decay signals hold:
   - **README:** a deprecated, moved, or seeking-maintainer signal (at most one, whatever the phrases).
   - **Backlog:** `percentUnansweredIssues` at least 50 with at least 5 sampled issues, OR at least 3 open pull requests with the oldest at least 365 days old.
   - **CI:** `ciStatus` is "failing".
   - **Long silence:** no activity of any kind for 730 or more days (or none at all), AND `commitTrend` is "declining" or "unknown", AND `distinctContributors12m` is at most 1.
4. WHEN quiet with exactly one decay signal THEN complete, with a reason that names it. WHEN quiet with none THEN complete.

### Requirement 2.2: README signals are weak

1. A moved or seeking-maintainer README SHALL count as one decay signal only for a quiet repository. It SHALL never make a repository dead alone, and SHALL never override recent activity. THE `movedTo` link SHALL keep working.

### Requirement 2.3: No-backlog guard

1. WHEN there are 0 open issues, 0 open pull requests, and the repository is not archived THEN it SHALL NOT be dead. A README signal no longer lifts this guard.

### Requirement 2.4: Reasons

1. Reasons SHALL be plain sentences built from numbers and fixed words. They SHALL NOT contain README text.

### Requirement 2.5: Status evidence

1. VitalSigns SHALL carry `statusEvidence`: an ordered list of `{ signal, value, direction }`, where direction is "alive", "decay", or "neutral". Values SHALL be built from numbers and fixed words, and SHALL say "unavailable" for an unavailable signal.
2. A passing CI run older than 365 days SHALL be "neutral".
3. A long-silence item SHALL appear only WHEN long silence holds.

### Requirement 2.6: Evidence strength

1. Code SHALL compute `evidenceStrength` from how many signals agree with the status:
   - alive: items pointing "alive" agree, items pointing "decay" disagree;
   - dead: "decay" agrees, "alive" disagrees;
   - complete: quiet, no backlog, no backlog decay, CI not failing, and a license each agree; "decay" items disagree.
2. "low" WHEN fewer than 2 agree, or at least as many disagree as agree. "high" WHEN 3 or more agree and no sample limit or unavailable signal weakens a disagreement. "medium" otherwise. (See resolved conflict 4.)
3. `evidenceNote` SHALL be one plain sentence with the counts, and SHALL name the sample limit or the unavailable signals WHEN they weaken the rating.

### Requirement 2.7: Replaced rule

1. THIS feature replaces "a deprecated README with no commit in 365 days is dead" (deprecated-signal-precision Requirement 3.3). Archived still always gives dead.

## Group 3: Score

1. THE score SHALL have seven parts that add up to 100:
   - Activity, max 25, from the freshest activity: 25 within 180 days, 19 within 365, 13 within 730, 6 within 1,460, otherwise 0. No activity gives 0.
   - Issue health, max 20: responsiveness 0 to 12 from `percentUnansweredIssues`, plus 0 to 8 from `issueCloseRate`. An unknown sub-part gives half its points.
   - Active forks, max 10: 0, 4, 7, then 10 for 3 or more.
   - License, max 10.
   - No backlog, max 15 (unchanged steps).
   - Not archived, max 10.
   - CI, max 10: passing 10, unknown 5, failing 0.
2. THE breakdown SHALL list each part as points out of max, and the Activity part SHALL show its source ("from last release", and so on).
3. THE score SHALL be the integer sum of the breakdown. The label thresholds do not change, and complete keeps "Complete, resting peacefully".

## Group 4: README phrases

1. THE deprecated phrases SHALL add "this project is now deprecated", "the project is deprecated", "this crate is deprecated", "this module is deprecated", "this tool is deprecated", "this app is deprecated", and "is fully deprecated". The bare word "deprecated" SHALL still not count. The negation-free matching, code-block, and 2,000-character rules SHALL NOT change.

## Group 5: Errors that help

### Requirement 5.1: Typed AI failure reasons

1. EVERY AI failure SHALL map to exactly one reason: `KEY_MISSING`, `QUOTA`, `BILLING`, `TIMEOUT`, `BAD_ANSWER`, or `REFUSED`. The public code stays `AI_FAILED`, with the reason in a `reason` field.
2. Mapping: no key, 401, or 403 gives KEY_MISSING; 429, 503, or 529 gives QUOTA; 402, or an error message that matches the fixed billing pattern, gives BILLING (a 429 stays QUOTA even when its message mentions billing); timeout or network gives TIMEOUT; a refusal gives REFUSED; anything else, including invalid output after the retry, gives BAD_ANSWER.
3. THE provider's error message SHALL only be tested against the billing pattern on the server, and SHALL never be stored, logged, or returned. Keys and request bodies SHALL never be exposed.

### Requirement 5.2: Messages

1. EACH reason SHALL have coroner-voice copy that says what happened and what to do: KEY_MISSING and BILLING tell the user that the site owner must act; QUOTA says to wait a few minutes; TIMEOUT says to try again; BAD_ANSWER and REFUSED say to try again or pick another repository.
2. THE AI_FAILED error screen SHALL use that copy WHEN the reason is known. KEY_MISSING and BILLING SHALL send "Try again" home, because asking again cannot help until the owner acts.

### Requirement 5.3: The numbers never depend on the AI

1. WHEN GitHub answered and the AI failed THEN the report SHALL show the vital signs, status, score, and evidence, with `autopsy: null`, `aiAvailable: false`, `aiFailure: { reason }`, and a notice "The coroner's notes are unavailable." with the reason's copy.
2. THAT report SHALL hide the AI-only sections (cause, purpose, what broke it, steps, alternatives, the analyst's evidence) and disable the RESURRECT.md download, saying why.
3. THAT report SHALL NOT be cached, so the next request tries the AI again. The VitalSigns cache still saves the GitHub requests.
4. WHEN the repository is not found THEN the not-found screen SHALL still show.
5. A saved example SHALL never be generated from a report without the coroner's notes.

## Group 6: Honest limits and transparency

1. Next to the score THE report SHALL say what Séance cannot see: private code, code quality, security flaws, and that samples are limited to 100 commits, 30 issues, and 100 pull requests.
2. THE certificate SHALL show the status evidence list, with each direction in words, and the evidence strength badge with its note.
3. THE vital signs list SHALL show the release and merge dates, contributors, trend, close rate, and CI status, with "unknown" for nulls, "unknown (GitHub did not answer)" for unavailable signals, and "None published" or "None among recently closed" when GitHub said there is none.

## Group 7: Benchmark

1. `benchmark/run.ts` SHALL print `evidenceStrength` and `activitySource`. The list stays 15 repositories, 5 per status, with no expected labels that were not verified.

## Correctness properties

- **P1:** Archived is never alive or complete.
- **P2:** With the freshest activity within 365 days and not archived, the status is alive.
- **P3:** A repository is dead only if archived, or quiet with at least two decay signals.
- **P4:** A README phrase alone (deprecated, moved, or seeking a maintainer) never makes a repository dead when every other signal is clean.
- **P5:** Activity points never decrease when any of the three dates becomes more recent.
- **P6:** The score is an integer from 0 to 100 and equals the sum of its breakdown.
- **P7:** For any status code, thrown error, or malformed body from the release, merged-pull-request, or CI request, the snapshot still succeeds with no data for that signal.
- **P8:** Bot-only commits never change `distinctContributors12m`, `commitTrend`, or the freshest human-commit date (while the sample stays under the 100-commit limit, because a full sample is a different sample).
- **P9:** `evidenceStrength` is always one of the three values, and never "high" when a sample limit was hit and signals disagree.
- **P10:** "Installation via npm is deprecated" and "the old API is deprecated" never produce the deprecated signal. The new whole-project phrases do.
- **P11:** The AI error mapping is total: any provider error maps to exactly one reason, and nothing returned or logged contains the secret test string.
