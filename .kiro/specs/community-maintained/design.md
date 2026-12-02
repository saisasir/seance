# Design: Community-maintained fork
## Flow
```
communityService.getCommunity(url)           unchanged calls: at most 11 GitHub calls
  -> github.fetchCommunity                   compare now also keeps behind_by
  -> buildCommunityFixes(vitals, raw, now)   pure
       forkFindings (unchanged)
       maintainedForks(forkFindings, pushedAt, behindBy, now)   new, pure, same inputs
  -> communityReportSchema.safeParse -> cache if complete
CommunityFixes.tsx                            new block "Community-maintained fork"
```
## Files
| File | Change |
| --- | --- |
| `src/lib/schemas.ts` | `gitHubCompareSchema` gains `behind_by` (optional). A missing value reads as unknown. |
| `src/lib/communityFixes.ts` | `maintainedForkSchema`, `pickMaintainedForks`, `maintainedForks` field on the report. |
| `src/components/CommunityFixes.tsx`, `src/lib/copy.ts` | The block and its text. |
| tests | `communityMaintained.test.ts`, `communityMaintained.property.test.ts`, component test. |

The logic sits in `communityFixes.ts`, not a new file, because the report schema needs it and `communityFixes.ts` already
holds `fileCategory` and `forkId`. A separate file would import both ways.

## Rules
Constants: `MAINTAINED_RECENT_DAYS = 180`, `MAINTAINED_MIN_COMMITS = ADOPT_MIN_COMMITS` (3).
`pickMaintainedForks` reads fork findings (which already passed: compare ok, human commits, meaningful files) and keeps
those with `categories` including `source`, `humanCommitsAhead >= 3` and a known `pushedAt` within 180 days.
`pushedAt` is the vital signs' fork push date, not the commit date, because that is the date the user can check on the
fork's page. The latest human commit date is shown too when every commit was read (`dateKind` is `last-commit`).

## Correctness properties
- **P1 (no guessing):** a fork with no `source` file, fewer than 3 human commits ahead, or an unknown or old push is never
  listed.
- **P2 (unknown stays unknown):** a missing `behind_by` gives `behindBy: null`, never 0.
- **P3 (only compared forks):** every entry matches a fork finding, so a failed compare never produces one.
- **P4 (links by code):** every URL matches `https://github.com/{owner}/{repo}` and is built from the full name.
- **P5 (bounds and order):** at most 3 entries, sorted by push date descending.
- **P6 (stable existing output):** `findings` and `recommendation` are the same with and without this feature's input.
- **P7 (no extra data):** the function reads nothing beyond fork findings, push dates, behind counts and the time.
- **P8 (wording):** no sentence contains "successor", "official" or "continuation".

## Deliberate-bug checks
Planned, one at a time after the tests exist:
1. Drop the `source` requirement (tests-only forks listed). P1 must fail.
2. Use `behind_by ?? 0`. P2 must fail.
3. Compare the push date with `>=` the wrong way (old pushes listed). P1 must fail.
4. Raise the cap to 4. P5 must fail.
5. Let the finding list change when the feature is on. P6 must fail.
