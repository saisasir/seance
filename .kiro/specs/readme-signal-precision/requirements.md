# Requirements: README signal precision

## Introduction

A README that says "superseded by" can wrongly make an active, well-maintained repository show as dead. Verified on 2026-11-29: the README of `zenazn/goji` says the project "has been superseded by a new version of Goji", and also that it "is still well-loved and well-maintained". Today `detectReadmeSignal` returns `moved` for it, and `classifyStatus` returns `dead`.

This feature narrows the `moved` signal. It extends `.kiro/specs/status-and-hardening` (Groups 1 and 4). It changes no score, no deprecated phrase, and no seeking-maintainer rule.

## Glossary

- **Scanned text**: the first 2,000 characters of the README with code removed. This is `readmeProse` today and does not change.
- **Strong move phrase**: "moved to", "has moved", "renamed to".
- **Weak move phrase**: "superseded by", "replaced by", and "use X instead" (X is one to three words).
- **Maintenance-positive phrase**: "still maintained", "well-maintained", "well maintained", "actively maintained", "still supported".
- **Counting move phrase**: a strong move phrase, or a weak move phrase that is not suppressed.
- **Recent**: the last human commit was at most 365 days ago.

## Resolved conflicts

1. **"Nearby" vs. "scanned text".** The earlier design note said a positive phrase must appear "nearby". The requirement text says "the scanned text also contains". This spec follows the requirement text: any non-negated positive phrase in the scanned text suppresses the weak move phrases. The scanned text is at most 2,000 characters, so "nearby" is already bounded.
2. **Rule 3 vs. status-and-hardening.** Resolved-conflicts item 1 there ("a moved repository is dead even with recent commits") is replaced by this feature. See Requirement 6.

## Requirement 1: Weak move phrases need no positive phrase

**User story:** As a developer, I want a README that says it was superseded but is still maintained to count as maintained, so that active projects are not shown as dead.

### Acceptance criteria

1. WHEN the scanned text contains a weak move phrase AND contains a maintenance-positive phrase that is not negated THEN `detectReadmeSignal` SHALL NOT count that weak move phrase.
2. WHEN no counting move phrase, deprecated phrase, or seeking-maintainer phrase remains THEN `detectReadmeSignal` SHALL return `none`.
3. THE matching of maintenance-positive phrases SHALL be case-insensitive, SHALL match whole words only, and SHALL allow any whitespace, including a line break, between the words of a phrase.
4. THE scanned text SHALL stay as it is: the first 2,000 characters, with fenced code, inline code, `<pre>`, and `<code>` removed. A positive phrase inside code or after the first 2,000 characters SHALL NOT suppress anything.

## Requirement 2: Negated positive phrases do not count

**User story:** As a developer, I want "no longer actively maintained" to stay a warning, so that a dead project's README cannot cancel its own warning.

### Acceptance criteria

1. A maintenance-positive phrase SHALL be negated WHEN "not", "no longer", "never", or a word ending in "n't" appears in the 25 characters before it, in the same sentence. A sentence ends at ".", "!", "?", or a blank line. A single line break does not end a sentence, because READMEs wrap sentences across lines.
2. A negated positive phrase SHALL NOT suppress any weak move phrase.
3. THE deprecated phrase list SHALL NOT change. In particular "no longer actively maintained" is not added to it.

## Requirement 3: Other signals are unchanged

1. THE strong move phrases SHALL keep returning `moved`, even when a maintenance-positive phrase is present.
2. THE deprecated phrases and the seeking-maintainer phrases SHALL NOT be affected by maintenance-positive phrases. The ranking stays: deprecated, then moved, then seeking-maintainer, then none.
3. THE `readmeMovedTo` function SHALL only take a URL that follows a counting move phrase. A suppressed weak phrase followed by a GitHub URL SHALL NOT produce a new location. The rest of `readmeMovedTo` is unchanged.

## Requirement 4: A moved README alone does not make an active repository dead

*(Changed by `.kiro/specs/signal-depth`: criterion 3 is replaced. A moved README on a quiet repository is one decay signal and needs a second one for dead. "Recent" now means any activity: a human commit, a published release, or a human-merged pull request.)*

**User story:** As a developer, I want a repository with a commit last month to be shown as alive, even if its README mentions a move.

### Acceptance criteria

1. WHEN `readmeSignal` is `moved` AND the last human commit is recent THEN `classifyStatus` SHALL NOT return `dead` because of the move.
2. WHEN `readmeSignal` is `moved`, the last human commit is recent, and no other dead rule holds THEN `classifyStatus` SHALL return `alive` and SHALL include the reason "The README mentions a move, but there was a human commit within the last year, so the project is still active."
3. WHEN `readmeSignal` is `moved` AND the last human commit is more than 365 days ago, or there is no human commit in the sample, THEN `classifyStatus` SHALL return `dead` with the existing reasons for a move.
4. THE reasons SHALL NOT contain README text or the new location. The report page shows the location as a link.

## Requirement 5: Archived and deprecated still always give dead

*(Changed by `.kiro/specs/deprecated-signal-precision`: only archived still always gives dead. A deprecated README is dead only when the last human commit is more than 365 days ago or missing. Requirement 3.2's "deprecated phrases" are now whole-project phrases. Changed again by `.kiro/specs/signal-depth`: a quiet deprecated README needs a second decay signal for dead.)*

1. WHEN the repository is archived, or `readmeSignal` is `deprecated`, THEN `classifyStatus` SHALL return `dead`, however recent the last commit is.
2. Rules 1.2.1 to 1.2.4 and 1.2.6 of status-and-hardening (archived, deprecated, the no-backlog guard, decay, seeking-maintainer) SHALL NOT change.

## Requirement 6: Report and documentation

1. WHEN the status is `alive` and `movedTo` is set THEN the report page SHALL still show the notice with the link to the new home. The notice SHALL say the README mentions a move, not that the project moved.
2. THE spec documents SHALL be updated:
   - status-and-hardening `requirements.md`: Resolved-conflicts item 1, Requirement 1.2 rule 5, Group 4 (moved phrases), and property P1.
   - status-and-hardening `design.md`: the signal table, the status rules, and "Limits".
3. THE existing tests that encode the old behavior SHALL be updated, not weakened or deleted: `status.test.ts` (a moved README with a commit 5 days ago, and the P1 property) and `vitals.hardening.test.ts` (a moved README with a recent commit).

## Acceptance example

After this feature, `npm run benchmark -- zenazn/goji` no longer says dead because of "superseded by". Goji has no open issues or pull requests, and its last human commit is from 2020, so it is `complete`.

## Correctness properties

- **P1:** WHEN a non-negated maintenance-positive phrase is present, "superseded by", "replaced by", and "use X instead" never produce a signal.
- **P2:** A repository with a human commit within 365 days is dead only if it is archived. *(Was "archived or deprecated" before deprecated-signal-precision. signal-depth widens "human commit" to any activity.)*
- **P3:** An archived repository is never complete or alive. *(Was "archived or deprecated" before deprecated-signal-precision, then "or a deprecated one with no human commit in 365 days". signal-depth removed the deprecated part.)*
- **P4:** A negated maintenance-positive phrase never suppresses a weak move phrase.
- **P5:** A strong move phrase gives `moved` whatever else the scanned text contains, unless it is deprecated.
