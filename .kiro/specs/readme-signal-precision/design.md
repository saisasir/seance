# Design: README signal precision

## Changes

| File | Change |
| --- | --- |
| `src/lib/readmeSignal.ts` | Split the move regex into strong and weak. Add maintenance-positive detection with a negation guard. `detectReadmeSignal` and `readmeMovedTo` both use one shared list of counting move phrases. |
| `src/lib/status.ts` | `moved` is dead only when the last human commit is more than 365 days ago or missing. Otherwise the repository falls through to `alive` with a "mentions a move" reason. |
| `src/components/ReportNotices.tsx` | Moved notice wording: "The README mentions a move to X." |
| Tests | New: `readmeSignal.precision.test.ts`, `status.precision.test.ts`, `vitals.readmePrecision.test.ts`, one test in `DeathCertificate.status.test.tsx`. Updated: `status.test.ts`, `vitals.hardening.test.ts`. |

No schema change: `readmeSignal` and `movedTo` keep their types.

## README signal

```
prose = readmeProse(text)                      // unchanged: 2,000 chars, no code
if DEPRECATED matches prose                    -> "deprecated"
if countingMovePhrases(prose) is not empty     -> "moved"
if SEEKING matches prose                       -> "seeking-maintainer"
else                                           -> "none"

countingMovePhrases(prose) = STRONG matches
                           + (WEAK matches, unless hasMaintenancePositive(prose))
```

- `STRONG`: `moved to`, `has moved`, `renamed to`.
- `WEAK`: `superseded by`, `replaced by`, and `use X instead` (X is one to three words, as before).
- `MAINTAINED`: `still maintained`, `well-maintained`, `well maintained`, `actively maintained`, `still supported`. Case-insensitive, whole words, any whitespace between words (the existing `phrase()` helper).
- `isNegated(prose, index)`: take the 25 characters before the match, keep only what follows the last `.`, `!`, `?`, or blank line, and test it for `\b(?:not|no\s+longer|never)\b` or `n't\b` (straight or curly apostrophe). A single line break does not end a sentence: READMEs wrap sentences across lines (the goji README does), so splitting on every line break would miss "It is not\nstill maintained."
- `hasMaintenancePositive(prose)`: some `MAINTAINED` match is not negated.

The zero-width `\b` before "well" means "unwell maintained" does not match. A positive phrase inside code is already gone, because `readmeProse` removed it.

`readmeMovedTo` walks `countingMovePhrases` in text order instead of the old single regex, so a suppressed weak phrase can never supply a URL.

## Status

In `classifyStatus`, the `moved` branch is guarded:

```
movedIsDead = readmeSignal === "moved" && staleFor(daysSinceLastRealCommit, 365, strict)   // null or > 365
```

- `movedIsDead` pushes the existing dead reasons.
- Otherwise, when `readmeSignal` is `moved`, nothing is pushed in the dead list, so a recent commit reaches the alive branch. That branch adds the reason "The README mentions a move, but there was a human commit within the last year, so the project is still active."
- Everything else in the function stays as it is: archived and deprecated push dead reasons whatever the commit date, so rule 5 holds. Decay needs 730 or more quiet days and the seeking-maintainer rule needs more than 365, so neither can apply at the same time as a recent commit.
- The no-backlog guard is unchanged. It still excludes `moved`, which only means decay may add extra dead reasons next to a move that is already dead.

## Examples

| README | Last human commit | Backlog | Signal | Status |
| --- | --- | --- | --- | --- |
| "superseded by ... still well-loved and well-maintained" (goji) | 2020 | none | `none` | complete |
| "superseded by ... no longer actively maintained" | 2020 | any | `moved` | dead |
| "moved to github.com/a/b" | 3 days ago | any | `moved` | alive, with a link to `a/b` |
| "moved to github.com/a/b" | 800 days ago | any | `moved` | dead |
| "moved to github.com/a/b ... still maintained" | 800 days ago | any | `moved` (strong phrase) | dead |
| "this package is deprecated ... still maintained" | 3 days ago | any | `deprecated` | alive (was dead before deprecated-signal-precision) |
| "this package is deprecated ... still maintained" | 800 days ago | any | `deprecated` | dead |

## Tests

Test-first. The new tests fail on the current code for these reasons: the goji README returns `moved`, and a moved README with a recent commit returns `dead`.

| Property | File |
| --- | --- |
| P1, P4, P5 | `src/lib/readmeSignal.precision.test.ts` |
| P2, P3 | `src/lib/status.precision.test.ts` |

After implementing, each property was checked once by breaking the code on purpose, with the original files restored byte for byte afterwards:

| Deliberate bug | Result |
| --- | --- |
| Weak move phrases are never suppressed | caught (35 failures, including P1) |
| Negation guard removed | caught (10 failures, including P4) |
| A positive phrase also cancels strong move phrases | caught (5 failures, including P5) |
| A moved README needs two quiet years, not one, to be dead | caught (2 failures) |
| A very recent commit overrides archived | caught (4 failures, including P2 and P3) |

Writing the negation guard also exposed one bug in the first design: ending a sentence at every line break missed "It is not\nstill maintained." because READMEs wrap sentences across lines. A sentence now ends at ".", "!", "?", or a blank line.

## Limits

- Weak move phrases that survive are still common in healthy READMEs without a positive phrase ("replaced by a faster parser in v2"). They now only matter when the last human commit is more than a year old, which removes the worst case, an active repository labeled dead.
- A README that says "still maintained" and means something else, for example "the old branch is still maintained", suppresses weak phrases. That is the cost of using the whole scanned text.
- Strong move phrases ("moved to") still make a stale repository dead, even when it is a healthy project whose docs moved.
