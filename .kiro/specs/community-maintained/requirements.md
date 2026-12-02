# Requirements: Community-maintained fork
## Introduction
The community section lists forks that carry code changes the original lacks. It does not say whether one of them looks
like a fork that people are still working on. This feature adds one separate finding to that section: a
**community-maintained fork**. It answers product question 3, "Is a community already reviving it?".

Principle: code decides from data the section already holds. No AI, no new GitHub call. A fork is never called
"the successor". Séance only says what the data shows: ahead, behind, last push, kinds of files changed.

This extends `.kiro/specs/community-fixes`. It does not change `/api/autopsy`, the status rules, the Revival Score, the
recommendation rules or any evidence ID.

## Glossary
- **Real source changes**: the fork's compare against the default branch lists at least one file in the `source`
  category (see `fileCategory`). Tests, dependency files, docs and CI alone do not count.
- **Pushed recently**: GitHub's `pushed_at` for the fork is within the last 180 days.
- **Human commits ahead**: commits ahead that are not by a bot, among the commits read.

## Requirement 1: Which forks qualify
1. A fork SHALL be reported as community-maintained only when all of these hold: its compare answered, it has at least
   3 human commits ahead (the same minimum the `adopt-fork` rule uses), its changed files include a `source` file, and
   its `pushed_at` is known and within 180 days of the report time.
2. A fork whose compare failed, whose branch is missing, whose file list is missing or whose `pushed_at` is unknown
   SHALL NOT qualify. It SHALL NOT be called unmaintained either.
3. A fork's description or README, and an alternative named in the report, SHALL NOT be used. Séance does not guess a
   successor.
4. AT MOST 3 forks SHALL be listed, most recent push first, then more human commits ahead.
5. The feature SHALL make no extra GitHub request. The compare already read by the section is the only source.

## Requirement 2: What each entry says
1. EACH entry SHALL hold: the fork's full name, a link built by code from the validated name
   (`https://github.com/{owner}/{repo}`), commits ahead, human commits ahead, commits behind (`behind_by`, or `null` when
   GitHub left it out, shown as "unknown"), the last push date, the file categories changed, and the evidence ID of the
   matching fork finding (`FORK-{owner}/{repo}`).
2. EACH entry SHALL carry one plain sentence written by code from those numbers. It SHALL NOT call the fork a
   "successor", "official" or "continuation", and SHALL NOT name its owner outside the repository name.
3. THE entry SHALL say the activity is the fork's last push, not a promise of support.

## Requirement 3: Showing it
1. THE section SHALL show the entries in their own block, headed "Community-maintained fork", apart from the pull request
   and fork lists.
2. WHEN none qualifies and the section is complete THEN it SHALL say "No community-maintained fork with real code changes
   was found."
3. WHEN none qualifies and the section is not complete THEN it SHALL say the answer is unknown because GitHub did not
   answer for some forks, and what to do next.
4. THE block SHALL say how many forks were compared, and that only the 5 most recently pushed forks are looked at.
5. NO joke SHALL name or describe a fork owner.

## Requirement 4: Compatibility
1. EXISTING IDs, recommendation rules and the evidence catalogue SHALL NOT change. A maintained fork is also an ordinary
   fork finding, so the plan already has its evidence under the same `FORK-` ID.
2. THE report SHALL gain one field, `maintainedForks`. Its absence in tests built by `buildCommunityFixes` is impossible:
   the builder always sets it.
