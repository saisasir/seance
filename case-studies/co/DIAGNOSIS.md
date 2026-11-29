# Autopsy: tj/co

Séance ran on [tj/co](https://github.com/tj/co) on 2026-11-30 with Google Gemini as the AI step. The full report is in [`report.json`](report.json). Re-create it with:

```bash
npx tsx --conditions=react-server case-studies/diagnose.ts tj co case-studies/co/report.json
```

## Verdict

| | |
| --- | --- |
| Status | **Dead** |
| Evidence strength | medium |
| Revival Score | **46 / 100**, "Hard but possible" |
| Confidence (AI) | high |
| Time of death | 2016-10-17, the last human commit and the last merged pull request |

## What GitHub reports

| Signal | Value |
| --- | --- |
| Stars / forks | 11,823 / 777 |
| License | MIT |
| Archived | No |
| Last human commit | 2016-10-17, 3,695 days before the run |
| Last release | none published |
| People committing in the last year | 0 |
| Open pull requests | 14, the oldest 4,060 days old |
| Open issues | 30 (37% of the 30 sampled issues were closed) |
| Commit trend, CI | unknown (GitHub returned nothing usable) |

Score breakdown (points out of maximum): activity 0/25, issues 11/20, forks 10/10, license 10/10, no backlog 0/15, not archived 10/10, CI 5/10. The total is 46.

## Cause of death, as the coroner wrote it

> Development stopped because the project was superseded by native language features. With the introduction of async/await in JavaScript, the generator-based control flow provided by this library is no longer necessary for modern Node.js applications.

Séance's own resurrection steps for this report were: adopt native `async`/`await`, migrate to standard Promise patterns, and replace the dependency where generator patterns are still needed.

## What this means for a revival

The report points away from "bring it back unchanged". The project is not dead for lack of interest: 777 forks and 11,823 stars say the code was useful. It is dead because the language absorbed its main job.

That leaves two honest paths, and the revival in [`../co-revived`](../co-revived) takes both:

1. **For code that still uses `co`:** a typed, dependency-free port that keeps the original behavior (the original 11 test files, ported, all pass) and fixes defects found by reading the source.
2. **For everyone else:** a migration guide to native `async`/`await`.

Séance did not find an alternative to recommend: the `modernAlternatives` list in the report is empty. Nothing was invented to fill it.

The original release history is kept for reference in [`ORIGINAL-History.md`](ORIGINAL-History.md).
