# Requirements: Community fixes waiting

## Introduction

A dead repository often has its fixes already written. They sit in open pull requests nobody merged and in forks that kept going. Today the report lists the 5 most recently pushed forks, which are often noise: a README edit, a CI tweak, a bot bump.

This feature answers product question 3, "Is a community already reviving it?", with evidence: which open pull requests and which forks carry real code changes, what they change, and what to do with them.

Principle: code finds and describes the fixes. No AI is used here. Every link is built by code from validated names and numbers.

This feature extends `.kiro/specs/core-engine` and `.kiro/specs/signal-depth`. It adds no accounts, no database and no background jobs. It does not change `/api/autopsy`, the status rules, the Revival Score, or the existing "Living forks" section. Every test mocks GitHub.

## Glossary

- **Candidate pull request**: an open pull request that is not a draft and was not opened by a bot.
- **Candidate fork**: one of the active forks already in `VitalSigns.activeForks` (pushed in the last 365 days, at most 5).
- **Human commit ahead**: a commit in the fork that the upstream default branch does not have, not made by a bot.
- **Meaningful change**: a set of changed files that includes at least one file in the source, test or dependency categories (Requirement 2.1).
- **Finding**: a candidate pull request or candidate fork with a meaningful change.

## Resolved conflicts

1. **Which fork branch to compare.** The forks list does not say which branch a fork uses, and asking each fork costs a call. Séance compares the fork's branch with the same name as the upstream default branch. If that branch does not exist in the fork, GitHub answers 404 and the fork is listed as "not compared". The UI says which branch was compared.
2. **"Relevant commits" for pull requests.** Listing a pull request's commits costs another call per pull request. Pull requests show their changed files; forks show their commits ahead. Both link to GitHub for the rest.
3. **Lockfiles.** A change to only `package-lock.json` (or another lockfile) counts as a dependency change and is meaningful. Dependency bumps often are the fix for an install or security problem.
4. **Bot authors.** A pull request opened by a bot is not a candidate, even if a human edited it later, because the list shows who opened it.

## Requirement 1: Data from GitHub

1. THE GitHub client SHALL request `GET /repos/{o}/{r}/pulls?state=open&sort=updated&direction=desc&per_page=30` for recently updated open pull requests, with number, title, author, draft flag, created and updated dates.
2. FOR the 5 most recently updated candidate pull requests, THE client SHALL request `GET /repos/{o}/{r}/pulls/{number}/files?per_page=100`.
3. FOR each candidate fork, THE client SHALL request `GET /repos/{o}/{r}/compare/{o}:{branch}...{forkOwner}:{branch}?per_page=20`, where `branch` is the upstream default branch.
4. AN uncached community section SHALL make at most 11 GitHub calls: 1 pull request list, at most 5 file lists, at most 5 compares.
5. WHEN the pull request list fails (any GitHub error) THEN the pull request part SHALL be "unavailable" and forks SHALL still be checked. WHEN a file list or compare fails THEN only that item SHALL be "not checked", with no guess about its contents.
6. WHEN the pull request list answers 404 THEN pull requests are disabled: an empty list, not unavailable.
7. EVERY response SHALL be validated with Zod. Path values SHALL be encoded. Requests SHALL use the existing timeout and same-origin redirect rules.

## Requirement 2: Deciding what is meaningful

1. EVERY changed file SHALL get exactly one category, by path: `docs`, `ci`, `tests`, `dependencies`, `source`, or `other`.
   - `docs`: Markdown, reStructuredText, text files, images, `docs/` or `doc/` folders, LICENSE, CHANGELOG, AUTHORS, CONTRIBUTING.
   - `ci`: `.github/`, `.circleci/`, `.travis.yml`, `appveyor.yml`, `azure-pipelines.yml`, `.gitlab-ci.yml`, `Jenkinsfile`.
   - `tests`: a `test`, `tests`, `__tests__` or `spec` folder, or a file name containing `.test.` or `.spec.`, or starting with `test_`.
   - `dependencies`: known manifests and lockfiles (`package.json`, lockfiles, `requirements*.txt`, `pyproject.toml`, `setup.py`, `setup.cfg`, `Pipfile`, `go.mod`, `Cargo.toml`, `Gemfile`, `pom.xml`, `build.gradle`, and their lockfiles).
   - `source`: a file with a known source-code extension.
   - `other`: anything else, including editor and git config files.
2. A change SHALL be meaningful IF AND ONLY IF it includes a `source`, `tests` or `dependencies` file.
3. A fork SHALL be a finding only IF it has at least one human commit ahead AND its changed files are meaningful.
4. A pull request SHALL be a finding only IF it is a candidate AND its changed files are meaningful.
5. WHEN GitHub reports more files than it returned (300 for compares, 100 for pull request files) THEN the item SHALL be described with the files seen and SHALL say the list was cut short.

## Requirement 3: Describing each finding

1. EACH finding SHALL show: its kind, the pull request number and title or the fork name, the author (pull requests) or owner (forks), the last updated date (pull requests) or last human commit date (forks), files changed with additions and deletions, the categories touched, and a direct GitHub link.
2. EACH fork finding SHALL show its human commits ahead and up to 3 of their first message lines, each at most 120 characters.
3. "What changed" SHALL be a sentence built by code from the categories and the top-level folders touched, for example "Changes 4 source files in lib/ and 1 dependency file."
4. "Why it matters" SHALL be built by code from fixed rules on the categories and on whole words in the title or commit messages (for example "fix", "security", "CVE", "Node", "Python", "types", "memory"), and SHALL say that it is based on the title or commits.
5. TEXT from GitHub (titles, commit messages, names) SHALL be shown as plain text and never as HTML or a link target.
6. EVERY link SHALL be built by code: `https://github.com/{o}/{r}/pull/{number}` and `https://github.com/{fork}` from validated values.

## Requirement 4: Ranking and the recommendation

1. Pull request findings SHALL be ordered by updated date, newest first. Fork findings SHALL be ordered by human commits ahead, then by last human commit date.
2. THE section SHALL show at most 5 pull request findings and 5 fork findings.
3. THE section SHALL give one recommendation, decided by fixed rules in this order:
   1. Status alive: **Continue the original project**. Review the open pull requests with the maintainers.
   2. A fork finding with at least 3 human commits ahead and a commit in the last 365 days: **Adopt a community fork**, naming it, and suggesting contact with its maintainer.
   3. Any pull request finding: **Review the unmerged fixes**.
   4. Any fork finding: **Reuse an existing contribution**, by cherry-picking its commits.
   5. Otherwise: **No community fixes found**. Start from the original, or see the alternatives.
4. THE recommendation SHALL list the finding IDs it is based on.

## Requirement 5: Delivery

1. THE section SHALL load from `POST /api/report/community` with body `{ url }`, after the certificate is shown.
2. THE route SHALL have its own per-IP limit of 40 requests a minute, separate from the autopsy limit.
3. THE result SHALL be cached for 10 minutes per repository. The vital signs it needs SHALL come from the existing vitals cache, so a report that was just loaded costs no extra GitHub calls for them.
4. THE response SHALL be validated with Zod on the server and in the browser.
5. THE UI SHALL show a loading state, an error state with a retry button, an empty state that says what was checked, and the findings.
6. THE section SHALL say what was checked: how many pull requests were sampled, which forks were compared and on which branch, and which items could not be checked.

## Requirement 6: Evidence for later features

1. EACH finding SHALL have a stable ID: `PR-{number}` for pull requests and `FORK-{owner}/{repo}` for forks, so the recovery plan (`.kiro/specs/recovery-architect`) can cite it.
