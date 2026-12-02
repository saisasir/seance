# Requirements: Simulator scenarios
Extends `.kiro/specs/resurrection-simulator` (roadmap item 9). The old spec and its tests are unchanged.
## Intent
The simulator has six score fixes. Readers also ask "what if I update the dependencies?", "what if I replace what is deprecated?" and "what if I use that community fork?". It also does not say what would still be wrong after the fixes. This feature adds three scenarios and a "Remaining risks and next steps" panel. It makes no request. It reads the community and ecosystem sections the page already loaded.
## Honesty rules
- Everything stays arithmetic on the published score rules, or a plain list built from collected data. It is hypothetical and never changes the real score, status or report.
- The score has no dependency input. The dependency scenarios therefore never show a number. They only remove risk lines in the panel.
- The ecosystem record reads the packages published from the repository (advisories and deprecation of their latest version). It does not read the repository's own dependency list. The text says so.
- A scenario whose data did not load is shown as unavailable with the reason, or is not listed while the data is still loading. It is never assumed true. "None found" and "unknown" stay different.
- "Not measured" stays "not measured". Test coverage is listed as a risk every time.
## Requirements
1. **Props.** The simulator SHALL take the ecosystem record and the community report as optional props, each either the loaded report or "unavailable". WHEN both are absent THEN it SHALL show exactly the old seven scenarios and score as before. The "Remaining risks and next steps" panel is shown in this case too, and says that the registry data is unknown.
2. **Adopt a community fork.** WHEN the community report is loaded THEN the simulator SHALL list "Adopt a community fork". It SHALL be available only when a fork finding has a date of its last commit by a person and that date is newer than the freshest activity (or the freshest activity is unknown). Ticking it SHALL set the days since the freshest activity to the days since that fork commit, as of the time the vital signs were read, and change no other input. The text SHALL say it is hypothetical and that it does not say the fork is good or maintained.
3. **Fork not available.** WHEN the community report did not load THEN the scenario SHALL read unavailable ("did not load"). WHEN it loaded but holds no such fork THEN it SHALL say so, and WHEN GitHub left part of it unanswered (`complete` is false) THEN it SHALL say that a fork may exist that Séance did not see.
4. **Update the dependencies.** Available only when a published package has one or more known advisories. It SHALL read "This does not change the score. It removes these risks." and SHALL appear only in the risks panel. Ticking it removes the advisory lines from the panel and lists them as hypothetically cleared.
5. **Replace deprecated libraries.** The same, for a published package marked deprecated.
6. **Dependency scenarios, no data.** WHEN the ecosystem record did not load THEN both SHALL read unavailable. WHEN it loaded and no advisory (or deprecation) was found THEN the scenario SHALL read unavailable with "none found". WHEN the counts are unknown THEN it SHALL read unknown.
7. **Panel.** Under the result, the panel SHALL list what is still true after the ticked scenarios, each line with a plain statement and a next step, built by code from the same inputs: archived, no license, CI failing or unknown, unanswered issues (or unknown), backlog above 3, activity older than 180 days (or unknown), advisories, deprecation, and the unmeasured test coverage. A line SHALL appear only when its data says so. Unknown data SHALL give an "unknown" line, never a risk and never silence.
8. **Same score.** The simulated score SHALL be `revivalScore` on a copy of the inputs, and never lower than the real score. With nothing ticked it SHALL equal the real score.
9. **Accessibility.** The new scenarios are checkboxes in labelled groups. The panel is a labelled region with a list.
## Correctness properties
- **P1:** With no extras, the result equals the old `simulate` result for any ticks.
- **P2:** The simulated score is at least the real score and at most 100, with any ticks.
- **P3:** The dependency scenarios never change any score input, so the score is the same with or without them ticked.
- **P4:** "Adopt a community fork" changes only `daysSinceLastActivity`, and only to a smaller value.
- **P5:** A risk line appears only when its data says so. With data that did not load, an "unknown" line appears and a risk line does not.
- **P6:** Ticking a score scenario removes its own risk line, and never adds one.
- **P7:** The order of ticks does not change the result.
- **P8:** The vital signs, the ecosystem record and the community report passed in are not changed.
## Limits
Not built: scenarios that need data Séance does not collect (test coverage, dependency age of the repository's own manifest).
