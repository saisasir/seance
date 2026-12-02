> Extended by `.kiro/specs/simulator-scenarios` (three more scenarios and the "Remaining risks and next steps" panel).
# Requirements: Resurrection simulator

## Intent
A developer deciding whether to revive a dead project asks "what would it take?" The Revival Score shows seven parts, but not which fixes would move it. The simulator lets the reader tick the fixes they would make and see what the same score rules would give. It runs in the browser, on the vital signs already on the page. It makes no request.

## Honesty rules
- The simulator is **arithmetic on the published score rules**. It is not a prediction that the fixes would work, and it never claims that a project would come back to life.
- Every result says it is hypothetical. The real score, status and report are never changed.
- Séance does not measure test coverage. The "improve test coverage" scenario therefore says "not measured" and changes nothing.
- When the starting score cannot be rebuilt exactly from the vital signs, the simulator does not run, and it says so.

## Requirements
1. **Scenarios.** The simulator SHALL offer these scenarios: fresh activity (a commit or release this week), add a license, answer the unanswered issues, triage the backlog to 3 or fewer, fix the CI, unarchive, and improve test coverage.
2. **Applicable only.** A scenario that cannot change anything for this project SHALL be shown as unavailable with the reason (for example "Already has a license."), and SHALL NOT be tickable.
3. **Same rules.** The simulated score SHALL be computed by the same `revivalScore` function and the same inputs as the real score, with only the ticked scenarios applied to a copy.
4. **Baseline check.** The simulator SHALL run only when the score rebuilt from the vital signs equals the score on the page. Otherwise it SHALL show "The simulator cannot rebuild this score, so it is off."
5. **Result.** The simulator SHALL show the real score, the simulated score, the difference, the label, and the points of each part before and after.
6. **Bounded.** No scenario SHALL raise a part above its maximum. The simulated score SHALL stay between 0 and 100 and SHALL NOT be lower than the real one.
7. **Coverage.** Ticking "improve test coverage" SHALL show "Not measured: Séance does not measure test coverage, so this changes nothing." and SHALL NOT change the score.
8. **Dead projects only.** The simulator SHALL appear for a dead project. For an alive or complete project the score reads as health, so the simulator is not shown.
9. **Accessibility.** The scenarios SHALL be a labelled group of checkboxes, and the result SHALL be announced politely when it changes.

## Correctness properties
- **P1:** With nothing ticked, the simulated score equals the real score.
- **P2:** The simulated score is at least the real score and at most 100.
- **P3:** The order in which scenarios are ticked does not change the result.
- **P4:** Each part stays within its maximum.
- **P5:** The vital signs passed in are not changed.
- **P6:** The test coverage scenario never changes any input.