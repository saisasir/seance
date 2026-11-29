# Requirements: Séance status and hardening

## Introduction

Séance treats every quiet repository as dead. This feature classifies a repository as alive, complete, or dead, makes the data and the AI output harder to fool, and protects the service from abuse and cost. It extends the core engine, AI autopsy, and UI specs. It adds no accounts, no database, and no background jobs.

## Glossary

- **Real commit**: a commit whose author is not a bot (see Requirement 2.1).
- **Backlog**: open issues plus open pull requests. GitHub's `open_issues_count` already counts both.
- **Status**: `alive`, `complete`, or `dead`, computed by code from fixed rules.
- **README signal**: `deprecated`, `moved`, `seeking-maintainer`, or `none`, detected in the README.
- **Saved example report**: a report for one of the three example repositories, generated ahead of time and committed as JSON.
- **Stale for N days**: `daysSinceLastRealCommit` is `null` (no real commit in the sample) or at least N. For the 365-day rules the comparison is strictly greater than 365, so a commit exactly 365 days ago still counts as alive.

## Resolved conflicts

These parts of the brief contradict each other. This spec resolves them as follows:

1. **Moved vs. P1.** *(Replaced by `.kiro/specs/readme-signal-precision`.)* This spec first let rule 1.3 win: a moved repository was dead even with recent commits, so P1 read "alive unless archived, deprecated, or moved". That labeled active projects dead (zenazn/goji, whose README says it was superseded but is "still well-maintained"). Now P1 wins for `moved`: a moved README makes a repository dead only when its last human commit is more than 365 days ago or missing. P1 reads "alive unless archived or deprecated".
1a. **Deprecated vs. P1.** *(Added by `.kiro/specs/deprecated-signal-precision`.)* Rule 1.2.2 first made a deprecated README dead however recent the last commit was, and the bare word "deprecated" was enough. That labeled active projects dead (anthropics/claude-code, whose README says "Installation via npm is deprecated"). Now the deprecated phrases are about the whole project, and a deprecated README makes a repository dead only when its last human commit is more than 365 days ago or missing. P1 reads "alive unless archived".
1b. **Evidence first.** *(Added by `.kiro/specs/signal-depth`.)* The rules in Requirement 1.2 are replaced by signal-depth Requirement 2.1: archived is dead; activity (a human commit, a published release, or a human-merged pull request) within 365 days is alive; a quiet repository is dead only with two or more decay signals; otherwise complete. README phrases are one weak signal and never decide a status alone, so the "deprecated is dead after a year" rule from 1a is replaced too.
2. **Seeking a maintainer vs. no backlog.** Rule 4.3 makes seeking-maintainer a dead signal, but rule 1.4 and P3 say a repository with no backlog that is not archived, deprecated, or moved is never dead. Rule 1.4 wins: it says "never", and P3 tests it.
3. **Decay through closed issues.** The unanswered share is measured over recent issues in any state. Without a guard, a repository with 0 open issues could still be dead because closed issues had no reply. The rule 1.4 guard is applied before the decay rule, so this cannot happen.
4. **Bot message rule.** Requirement 2.1 ignores dependency-bump messages "only when made by a bot". Every bot commit is already ignored, so this clause adds nothing and has no separate code.
5. **Archived date.** GitHub's REST API has no archive date. The date check (3.1) accepts the last real commit date and `pushed_at`.

## Group 1: Status classification

### Requirement 1.1: `classifyStatus`

1. THE Engine SHALL provide a pure function `classifyStatus(signals)` in `src/lib/status.ts` that returns `{ status, reasons }`, where `status` is `"alive"`, `"complete"`, or `"dead"` and `reasons` holds 1 to 8 plain sentences.
2. THE signals SHALL be `daysSinceLastRealCommit`, `openIssueCount`, `percentUnansweredIssues`, `issuesSampled`, `openPullRequestCount`, `daysSinceOldestOpenPullRequest`, `archived`, `readmeSignal`, `movedTo` (an `owner/repo` or `null`), `stars`, and `forks`. `stars` and `forks` do not change the status.

### Requirement 1.2: Rules

*(Replaced by `.kiro/specs/signal-depth`, Requirement 2.1. Kept for history. What changed: activity also counts releases and human-merged pull requests; decay (rule 4), a moved README (rule 5), a deprecated README (rule 2), and seeking a maintainer (rule 6) are now decay signals that need a second one for dead; the no-backlog guard (rule 3) no longer has a README exception; failing CI and long silence are new decay signals.)*

THE Engine SHALL apply these rules in order. The first rule that matches decides the status. WHEN the status is dead, `reasons` SHALL list every dead rule that holds.

1. WHEN the repository is archived THEN dead.
2. WHEN `readmeSignal` is `deprecated` AND the repository is stale for more than 365 days THEN dead, with the reason "The README says the project is deprecated or no longer maintained." WHEN `readmeSignal` is `deprecated` and the last human commit is within 365 days, rule 2 does not apply, and the status is alive with the reason "The README says the project is deprecated, but there was a human commit within the last year, so the project is still active." *(Changed by deprecated-signal-precision.)*
3. **No-backlog guard:** IF `openIssueCount` is 0, `openPullRequestCount` is 0, the repository is not archived, and `readmeSignal` is neither `deprecated` nor `moved`, THEN rules 4 and 6 SHALL NOT apply.
4. **Decay:** WHEN the repository is stale for 730 days AND either (`percentUnansweredIssues` is at least 50 and `issuesSampled` is at least 5) or (`openPullRequestCount` is at least 3 and the oldest open pull request is at least 365 days old) THEN dead.
5. WHEN `readmeSignal` is `moved` AND the repository is stale for more than 365 days THEN dead. The reason SHALL say the project moved, and SHALL say whether a new GitHub repository is named, without repeating README text. WHEN `readmeSignal` is `moved` and the last human commit is within 365 days, rule 5 does not apply, and the status is alive with the reason that the README mentions a move. *(Changed by readme-signal-precision.)*
6. WHEN `readmeSignal` is `seeking-maintainer` AND the repository is stale for more than 365 days THEN dead.
7. WHEN `daysSinceLastRealCommit` is at most 365 THEN alive.
8. Otherwise complete.

### Requirement 1.3: Revival Score

*(Changed by `.kiro/specs/signal-depth`, Group 3: seven parts. Recency became Activity (same steps, from the freshest of commit, release, and merge); issue responsiveness became Issue health (12 for replies plus 8 for the close rate); forks and not archived dropped to 10 each; CI is new (10). Labels and thresholds are unchanged.)*

1. THE Revival Score SHALL be the sum of:
   - **Recency** (max 25): at most 180 days gives 25, at most 365 gives 19, at most 730 gives 13, at most 1460 gives 6, otherwise 0. `null` gives 0.
   - **Issue responsiveness** (max 20): unchanged.
   - **Active forks** (max 15): unchanged.
   - **License** (max 10): unchanged.
   - **No backlog** (max 15): a backlog of 0 gives 15, 1 to 3 gives 10, 4 to 10 gives 5, more gives 0.
   - **Not archived** (max 15): unchanged.
2. THE score SHALL be an integer from 0 to 100 equal to the sum of its breakdown.
3. THE labels SHALL stay the same, except that WHEN the status is complete THE label SHALL be "Complete, resting peacefully".

### Requirement 1.4: Status in VitalSigns and the AI input

1. THE Engine SHALL add `status`, `statusReasons`, `readmeSignal`, `movedTo`, and `backlog` (open issues, open pull requests, whether the pull request list hit its limit, and the age of the oldest open pull request) to VitalSigns.
2. THE AI input SHALL include the status and the reasons. THE system prompt SHALL tell the model to explain why the repository is quiet, using the reasons, and never to contradict the status.
3. WHEN the status is complete THE Engine SHALL replace `whatBrokeIt` with one fixed sentence saying nothing is broken, whatever the model wrote. THE prompt SHALL tell the model not to invent problems.
4. WHEN the status is alive THE prompt SHALL tell the model not to write a cause of death or invent problems, to explain why the project looks active, and to set `timeOfDeath.date` to "unknown". THE Engine SHALL keep `whatBrokeIt` only WHEN every item is backed by the backlog, unanswered-issue, or license facts in VitalSigns, and SHALL otherwise replace it with a short list built in code from those facts. *(Added by deprecated-signal-precision, Requirements 4 and 5. signal-depth adds the release age, merge age, contributor count, and close rate as backing numbers.)*
5. *(Added by signal-depth.)* THE AI input SHALL include `statusEvidence`, `evidenceStrength`, `evidenceNote`, and `activitySource`, and the prompt SHALL tell the model to cite them and to name each warning sign of a "complete" repository. WHEN the AI fails and GitHub answered THE report SHALL show the numbers without the coroner's notes (signal-depth Requirement 5.3).

### Requirement 1.5: Status in the UI

1. THE report SHALL show a status badge that reads "Status: Alive", "Status: Complete", or "Status: Dead".
2. WHEN the status is complete THE report SHALL use a calm card with the green accent instead of the tombstone, title the cause section "Why it is quiet", and title the score "Health score".
3. THE report SHALL list the status reasons under the header.
4. THE example buttons SHALL be `atom/atom` and `ariya/phantomjs` (archived, so dead) and `douglascrockford/JSON-js` (complete).

## Group 2: Honest data

### Requirement 2.1: Bot commits

1. THE Engine SHALL treat a commit as a bot commit WHEN its GitHub author's `type` is `Bot`, or its author login ends with `[bot]`. WHEN the commit has no linked GitHub author THE git author name SHALL be checked instead.
2. THE Engine SHALL ignore bot commits when computing `lastRealCommitDate`, `daysSinceLastRealCommit`, and `commitsPerYear`. These names replace `lastCommitDate` and `daysSinceLastCommit`.
3. THE Engine SHALL add `botCommits` to `samples`.

### Requirement 2.2: Forks

1. WHEN the repository is a fork THE Engine SHALL add `forkOf: { parent, source }`, each with a full name and a GitHub URL.
2. THE report SHALL show "This is a fork of {parent}. Analyze the original?" with a link to the report for the parent.

### Requirement 2.3: Sampling honesty

1. THE report SHALL say exactly what was sampled, for example "Based on the last 100 commits and 26 issues.", and how many bot commits were ignored.
2. WHEN the commit sample hit 100, the issue sample hit 30, or the pull request list hit 100, THE report SHALL say the related numbers may be undercounted.

### Requirement 2.4: Renames and redirects

1. THE GitHub client SHALL follow `301`, `302`, `307`, and `308` redirects itself, up to 3 hops, and only to `https://api.github.com`, so the token never leaves GitHub's API host. A redirect anywhere else SHALL fail with `UPSTREAM_ERROR`.
2. THE Engine SHALL take the owner and repo from GitHub's `full_name`, and SHALL set `renamedFrom` to the requested name WHEN it differs, ignoring case.
3. THE report SHALL show the canonical name and, WHEN renamed, a note with the old name.

## Group 3: Trustworthy AI

### Requirement 3.1: Date check

1. AFTER the AI responds THE Engine SHALL keep `timeOfDeath.date` only WHEN it equals the UTC `YYYY-MM-DD` of the last real commit or of `pushed_at`.
2. OTHERWISE THE Engine SHALL set the date to "unknown", replace the reason with a fixed sentence, and add an evidence note. Neither SHALL repeat the rejected date.
3. THE prompt SHALL list the allowed dates.

### Requirement 3.2: Alternatives check

1. THE AI schema SHALL add an optional `repo` (`owner/name`) to each modern alternative.
2. THE Engine SHALL check each alternative with one GitHub repository search, at most 3 per report, on the server:
   - WHEN `repo` is a valid `owner/name`, search `repo:{owner/name}`. A match is that exact repository. GitHub answers `422` when it does not exist, which counts as not found.
   - OTHERWISE, search the cleaned name with `in:name fork:false archived:false`, sorted by stars. A match has the same name after removing case and punctuation.
   - A match SHALL also be public, not a fork, not archived, and have at least 1,000 stars (5,000 for a name-only search) to count as well known.
3. THE Engine SHALL drop alternatives with no match, mark matched ones `verified: true` with the repository URL from GitHub, and mark ones whose search failed `verified: false` with no URL. A failed search SHALL NOT fail the report.
4. THE report SHALL show "No verified alternatives found." WHEN no alternative is verified.

### Requirement 3.3: Honesty and injection

1. THE prompt SHALL keep the existing untrusted-text delimiters and rules.
2. THE status, the score, the dates, and the alternative links SHALL come from code and GitHub, never from the README, so README text cannot change them.

## Group 4: README signals

1. THE Engine SHALL provide a pure function `detectReadmeSignal(text)` that returns `deprecated`, `moved`, `seeking-maintainer`, or `none`, case-insensitively, checked in that priority order.
   - **Deprecated phrases:** "no longer maintained", "not maintained", "unmaintained", "end of life" (or "end-of-life"), "this project is deprecated", "this repository is deprecated", "this package is deprecated", "this library is deprecated", "this repo is deprecated", "project is archived", "repository is archived". The bare words "deprecated" and "archived" do not count on their own. *(Narrowed by deprecated-signal-precision.)* signal-depth added "this project is now deprecated", "the project is deprecated", "this crate is deprecated", "this module is deprecated", "this tool is deprecated", "this app is deprecated", and "is fully deprecated".
   - **Moved phrases:** strong ones, always counted: "moved to", "has moved", "renamed to". Weak ones: "superseded by", "replaced by", and "use X instead" (X is up to 3 words). A weak phrase counts only when the scanned text has no non-negated maintenance-positive phrase ("still maintained", "well-maintained", "well maintained", "actively maintained", "still supported"). *(Narrowed by readme-signal-precision.)*
   - **Seeking-maintainer phrases:** "looking for maintainer", "seeking maintainer", "help wanted: maintainer", "adopt this". An "a" or "new" before "maintainer" and a plural "maintainers" are also accepted.
2. THE function SHALL scan only the first 2,000 characters, and SHALL ignore fenced code blocks (backtick and tilde fences), inline code, and `<pre>` and `<code>` elements.
3. WHEN the signal is moved THE Engine SHALL take the first `github.com/{owner}/{repo}` URL within 300 characters after a move phrase that counts as `movedTo`, unless it is the repository itself. A weak phrase that a maintenance-positive phrase cancelled supplies no URL.

## Group 5: Abuse and cost protection

### Requirement 5.1: Daily AI cap

1. THE Engine SHALL allow at most `DAILY_AI_LIMIT` Anthropic requests per UTC day per server instance, counting retries. The default SHALL be 200, 0 SHALL turn the AI off, and a value that is not a whole number SHALL fail at startup.
2. WHEN the cap is reached THE Engine SHALL return `DAILY_LIMIT` with status 503 and the message "The coroner has gone home for the night. Come back tomorrow." It SHALL check the cap before calling GitHub, so a capped request costs no GitHub quota.
3. THE per-IP limit of 10 requests per minute SHALL stay as it is.
4. THE UI SHALL have a `DAILY_LIMIT` error screen whose button goes home, where the example graves still work.

### Requirement 5.2: Saved example reports

1. THE repository SHALL hold one JSON file per example in `src/lib/sampleReports/`. A file is either a validated saved report or a "not generated" marker.
2. WHEN a live autopsy for an example repository fails for any reason inside the service THE Engine SHALL serve its saved report with `savedExample.savedAt`. *(Changed by signal-depth: an AI failure with good GitHub data no longer fails, it shows the live numbers without the coroner's notes. Saved reports are served for GitHub failures and the daily cap. A saved report must have the coroner's notes.)* Requests blocked by the per-IP limit are not served a saved report.
3. THE report SHALL show "Saved example report from {date}".
4. `scripts/generate-samples.ts`, run by hand, SHALL build the files from real GitHub and Anthropic data through the same engine, and SHALL never save a fallback as a new sample.

### Requirement 5.3: GitHub token and health route

1. `GET /api/health` SHALL return `{ ok: true, githubAuth }`, where `githubAuth` says whether `GITHUB_TOKEN` is set.
2. WHEN `NODE_ENV` is `production` and the token is missing THE Engine SHALL log one warning per server instance, and SHALL never log secret values.

## Group 6: Score transparency

1. THE report SHALL show each breakdown part as "points out of max" (recency, issue responsiveness, active forks, license, no backlog, not archived), with a one-line "How this score works" explainer.
2. `benchmark/repos.json` SHALL list 15 candidate repositories (5 meant as alive, 5 as complete, 5 as dead). `expected` SHALL be "TODO" unless the label was checked against the GitHub API.
3. `benchmark/run.ts` SHALL fetch each repository, compute VitalSigns (status and score, no AI), and print expected status, actual status, match, score, label, and the first reason.

## Correctness properties

- **P1:** WHEN `daysSinceLastRealCommit` is at most 365, the status is alive, unless the repository is archived, which makes it dead. *(`moved` was removed from the exceptions by readme-signal-precision, and `deprecated` by deprecated-signal-precision. signal-depth P2 widens it: any activity within 365 days, including a release or a merge.)*
- **P2:** An archived repository is never complete or alive. *(The deprecated part added by deprecated-signal-precision was removed by signal-depth, where a quiet deprecated README needs a second decay signal.)*
- **P3:** A repository with 0 open issues, 0 open pull requests, and not archived is never dead. *(Was also "no deprecated or moved signal". signal-depth Requirement 2.3 dropped that exception.)*
- **P4:** `classifyStatus` is deterministic and always returns one of the three statuses with at least one reason.
- **P5:** The Revival Score is an integer from 0 to 100, and the breakdown sums to it. *(Still holds for signal-depth's seven parts, where it is P6.)*
- **P6:** Adding bot-only commits never changes `daysSinceLastRealCommit` or `commitsPerYear`.
- **P7:** For any AI response, a `timeOfDeath.date` that is not an allowed date is replaced with "unknown".
- **P8:** Alternatives that fail verification never appear in the final report.
- **P9:** `detectReadmeSignal` ignores phrases outside the first 2,000 characters and inside code blocks.
- **P10:** The daily cap never allows more than `DAILY_AI_LIMIT` AI calls in one UTC day.
