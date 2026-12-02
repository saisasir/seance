# Requirements: Timeline history
Extends `.kiro/specs/death-timeline` (roadmap item 8). The old spec is unchanged.
## Intent
The timeline shows five dated facts and one chart. It does not show the releases, who was still committing, or how issues and pull requests piled up. This feature adds release history from one more GitHub call, and three readings of data the vital signs already hold. It never invents a date.
## Honesty rules
- A **verified event** has a date GitHub returned. An **inferred reading** comes from a sample and says how big the sample was. The two look different on the page.
- GitHub's API does not give the date a repository was archived. Séance never states one. There is still no "date of death".
- A source that did not answer reads "unavailable". An answer with nothing in it reads "none found". The two are never mixed.
- A history Séance does not collect is said to be not collected. No series is drawn from a single number.
## Requirements
1. **Release list.** `POST /api/report/timeline` SHALL read `GET /repos/{owner}/{repo}/releases?per_page=100` once, validate it with Zod, drop drafts, and return for each release: tag, name (at most 80 characters), published date, prerelease flag, and a link built by code from owner, repo and `encodeURIComponent(tag)`. A release with no valid date, or a date in the future, SHALL be left out and counted.
2. **Fail soft.** WHEN GitHub does not answer THEN the section SHALL read "unavailable", the rest of the report SHALL be unaffected, and the answer SHALL NOT be cached.
3. **Release facts.** The timeline SHALL show release events (oldest first, dated, linked), the date of the last release, and the number of releases per calendar year (UTC) with zero years between the first and last release included. WHEN there is no release THEN it SHALL say "No releases found." WHEN GitHub returned 100 releases THEN it SHALL say "Showing the latest 100 releases."
4. **Contributors per year.** The vital signs SHALL keep, per calendar year of the commit sample, the number of distinct human commit authors (counts only, no names), from the commit request that already runs. The timeline SHALL label it "from a sample of the latest N commits". WHEN a saved report has no such field THEN it SHALL read "unknown".
5. **Issues.** The timeline SHALL show, as facts dated by when the report was read: open issues, the share of sampled issues with no reply, and the sample size. It SHALL say that the age of the oldest unanswered issue and an issue history are not collected.
6. **Pull requests.** The timeline SHALL show the age of the oldest open pull request and the date of the last merged pull request opened by a person, or "none found" / "unknown" as the old timeline does.
7. **Archive.** WHEN the repository is archived THEN the timeline SHALL say "GitHub does not give the date a repository was archived." and show the last push date as the nearest known fact, or "unknown" when there is none.
8. **Accessibility.** Each chart SHALL have a table with the same numbers, readable by a screen reader. The release list SHALL be an ordered list.
## Correctness properties
- **P1:** Release events are sorted by date, and every event date appears in the input.
- **P2:** Drafts, undated and future releases never appear. The per-year counts add up to the number of listed releases.
- **P3:** A release is counted in the UTC year of its own date.
- **P4:** An archive date is never produced: no text for an archived repository contains a date other than the last push date.
- **P5:** "unavailable" never reads "no releases found", and the reverse.
- **P6:** Every release link starts with `https://github.com/{owner}/{repo}/releases/tag/` and holds the encoded tag.
- **P7:** Per-year distinct authors never exceed the human commits of that year.
## Limits
One extra GitHub call per uncached report. At most 100 releases are read. Release history older than the latest 100 is not read.
