> Extended by `.kiro/specs/timeline-history` (release history, contributors per year, issue and pull request facts, archive note).
# Requirements: Death timeline

## Intent
The certificate shows a chart of commits per year but no sequence of events. A reader cannot see at a glance when the project began, when it was last touched in each way, and what is known versus guessed. This feature adds a timeline of dated facts under the chart. It is built from the vital signs already loaded, so it makes no new request.

## Honesty rules
- A **verified event** has a date that GitHub returned. Each one names where the date came from.
- An **inferred trend** is a reading of the commit sample. It says it is inferred and says how many commits it rests on.
- Séance never states a date of death. No event is labelled "death", "died" or "abandoned". The quiet period is shown as a count of days since the freshest activity.
- A signal that GitHub did not answer reads "unknown". A signal GitHub answered with nothing reads "none found". The two are never mixed.

## Requirements
1. **Verified events.** The timeline SHALL list, oldest first, each of these that has a date: repository created, last human commit, latest release, last merged pull request opened by a person, last push. Each event SHALL show its date, a plain label and its source.
2. **Last push.** The last push date SHALL be labelled as including any commit, because a bot can make it.
3. **Undated facts.** An archived repository SHALL be listed as "Archived on GitHub. GitHub does not say when." with no date. A release or merged pull request with no date SHALL read "none found" when GitHub answered, and "unknown" when the signal is in `unavailableSignals`.
4. **Quiet period.** WHEN the freshest activity is known THEN the timeline SHALL state the days since it, and the signal it came from. WHEN it is not known THEN it SHALL say "unknown".
5. **Inferred trends.** The timeline SHALL state the busiest year and the latest year of the commit sample with their counts, and the commit trend the vital signs computed. It SHALL label them as inferred from a sample of N commits, and SHALL say when the sample limit was reached. WHEN the sample holds no commit THEN it SHALL say that no trend can be read.
6. **No invented dates.** Every date shown SHALL come from a field of the vital signs. An invalid or future date SHALL be left out of the dated list and shown as "unknown".
7. **Order.** Events SHALL be sorted by date, and events with the same date SHALL keep a fixed order.
8. **Accessibility.** The timeline SHALL be an ordered list with text for every item, readable without the chart.

## Correctness properties
- **P1:** The events are sorted by date.
- **P2:** Every event date appears in the input.
- **P3:** No text contains "death", "died", "dead" or "abandoned" as a claim about a date.
- **P4:** A signal in `unavailableSignals` never reads "none found".
- **P5:** The builder is deterministic.