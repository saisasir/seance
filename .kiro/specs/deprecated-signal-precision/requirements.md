# Requirements: Deprecated signal precision

## Introduction

A README that deprecates one install method can make an active repository show as dead. Verified on 2026-11-29: the README of `anthropics/claude-code` says "Installation via npm is deprecated. Use one of the recommended methods below." and labels one install block "NPM (Deprecated)". The bare word "deprecated" makes `detectReadmeSignal` return `deprecated`, and `classifyStatus` then returns `dead`, although the repository has human commits from the same day.

This feature narrows the `deprecated` signal and stops a deprecated README alone from overriding recent human activity. It extends `.kiro/specs/status-and-hardening` (Groups 1, 3 and 4) and `.kiro/specs/readme-signal-precision` (Requirements 2, 3 and 5). It changes no score, no move phrase, and no seeking-maintainer rule.

## Glossary

- **Scanned text**: the first 2,000 characters of the README with code removed (`readmeProse`, unchanged).
- **Deprecated phrase**: one of the whole-project phrases in Requirement 1.1.
- **Recent**: the last human commit was at most 365 days ago.
- **Backed item**: a `whatBrokeIt` item that the vital signs support, as defined in Requirement 5.3.

## Resolved conflicts

1. **"Always dead" vs. this feature.** status-and-hardening rule 1.2.2 and readme-signal-precision Requirement 5 said a deprecated README is dead however recent the last commit is. This feature replaces that: only the archived flag still overrides commits.
2. **"end of life" vs. "end-of-life".** The old list held both spellings. The hyphenated form is the same phrase, so it stays.
3. **"backed by a number ... license".** A license is not a number. An item about the license is backed when GitHub reports no license (`hasLicense` is false).

## Requirement 1: Deprecated phrases are about the whole project

**User story:** As a developer, I want a README that deprecates one install method or one API to leave the project's status alone, so that an active project is not shown as dead.

### Acceptance criteria

1. `detectReadmeSignal` SHALL return `deprecated` only WHEN the scanned text contains one of: "no longer maintained", "not maintained", "unmaintained", "end of life" (or "end-of-life"), "this project is deprecated", "this repository is deprecated", "this package is deprecated", "this library is deprecated", "this repo is deprecated", "project is archived", "repository is archived".
2. THE bare word "deprecated" and the bare word "archived" SHALL NOT produce the signal on their own.
3. Matching SHALL stay case-insensitive, whole words only, and SHALL allow any whitespace, including a line break, between the words of a phrase.
4. THE ranking SHALL stay: deprecated, then moved, then seeking-maintainer, then none.

## Requirement 2: Negation rules still apply

1. THE readme-signal-precision negation rules SHALL NOT change. "no longer actively maintained" SHALL NOT be a deprecated phrase, and a negated maintenance-positive phrase SHALL still not suppress a weak move phrase.
2. Maintenance-positive phrases SHALL still not affect the deprecated phrases.

## Requirement 3: A deprecated README alone does not make an active repository dead

**User story:** As a developer, I want a repository with a human commit last week to be shown as alive, even if its README says it is deprecated.

### Acceptance criteria

1. WHEN `readmeSignal` is `deprecated` AND the last human commit is recent AND no other dead rule holds THEN `classifyStatus` SHALL return `alive` and SHALL include the reason "The README says the project is deprecated, but there was a human commit within the last year, so the project is still active."
2. WHEN the repository is archived THEN `classifyStatus` SHALL return `dead`, whatever the commits and the README say.
3. WHEN `readmeSignal` is `deprecated` AND the last human commit is more than 365 days ago, or there is no human commit in the sample, THEN `classifyStatus` SHALL return `dead` with the existing reason "The README says the project is deprecated or no longer maintained." *(Replaced by `.kiro/specs/signal-depth`, Requirement 2.7: a quiet deprecated README is one decay signal. Alone it gives "complete" with that reason as the warning. With a second decay signal and a backlog it gives dead.)*
4. THE reasons SHALL NOT contain README text.

## Requirement 4: The AI is told the truth about alive repositories

1. WHEN the status is `alive` THE prompt SHALL tell the model not to write a cause of death or invent problems, to explain why the project looks active, and to set `timeOfDeath.date` to "unknown".
2. WHEN the status is `alive` or `complete` THE report page SHALL NOT show "Time of death". It SHALL show the last human commit date under its own label ("Last pulse" or "Resting since").

## Requirement 5: Code checks `whatBrokeIt` for alive and complete repositories

1. WHEN the status is `complete` THE Engine SHALL replace `whatBrokeIt` with the one fixed "Nothing is broken" sentence (unchanged).
2. WHEN the status is `alive` THE Engine SHALL keep the model's `whatBrokeIt` only WHEN every item is backed. OTHERWISE it SHALL replace the whole list with a short fixed list built in code from the vital signs.
3. *(Widened by signal-depth: the days since the last release and the last merge, the contributor count, and the close rate (within 1 point) also back an item.)* An item SHALL be backed WHEN every number in it is one of the backlog, unanswered-issue, or sample numbers in the vital signs (open issues, open pull requests, GitHub's open issue and pull request total, the age in days of the oldest open pull request, the number of sampled issues, or the unanswered share within 1 percentage point), AND it contains at least one such number or, WHEN GitHub reports no license, it mentions the license.
4. THE code-built list SHALL hold one item for each of: open issues, open pull requests (with the age of the oldest), unanswered recent issues, and a missing license, each only WHEN it applies. WHEN none applies it SHALL hold one sentence saying no problems show in the data.
5. WHEN the status is `dead` THE Engine SHALL leave `whatBrokeIt` alone.

## Requirement 6: Documentation and old tests

1. THE spec documents SHALL be updated: status-and-hardening `requirements.md` (resolved conflicts, rule 1.2.2, rule 1.4.3, Group 4, P1, P2) and `design.md` (signal table, checks, Limits), and readme-signal-precision `requirements.md` (Requirement 5, P2, P3) and `design.md` (the deprecated example row).
2. THE existing tests that encode "deprecated is always dead" or the bare-word phrases SHALL be updated, not weakened or deleted.

## Acceptance example

After this feature, `npm run benchmark -- anthropics/claude-code` says `alive`, not `dead`.

## Correctness properties

- **P1:** With a human commit in the last 365 days, a repository is dead only if it is archived.
- **P2:** An archived repository is never alive or complete.
- **P3:** "this project is deprecated" is detected. "Installation via npm is deprecated", "the old API is deprecated" and "deprecated since v2" are not.
- **P4:** A deprecated README with no human commit in the last 365 days (more than 365 days ago, or none) is dead. *(Changed by signal-depth: dead only with a second decay signal. The property test now adds long silence and a backlog.)*
- **P5:** For an alive repository, every final `whatBrokeIt` item is backed, or is the fixed "no problems show" sentence.
