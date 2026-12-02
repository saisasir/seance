# Design: Timeline history
Extends `death-timeline`. The old `buildTimeline` is not changed.
- `src/lib/releaseHistory.ts` (pure): `releaseReportSchema`, `buildReleaseReport(ref, raw, now)`, `releaseUrl`, `releasesPerYear`.
- `src/lib/timelineHistory.ts` (pure): `buildHistory(vitals, releases)` returns release events, the release summary, per-year release counts, per-year authors, issue facts, pull request facts and the archive note.
- `src/lib/schemas.ts`: `gitHubReleaseListSchema`, and an optional `authorsPerYear` field on the vital signs (`[{year, authors}]`, five years like `commitsPerYear`). It is optional so saved reports stay valid.
- `src/lib/vitals.ts`: `authorsPerYear(commits, now)`, computed from the commit sample that is already fetched.
- `src/server/github.ts`: `fetchReleases(ref)` returns the validated list, or null (one safe log line) when GitHub does not answer.
- `src/server/timelineService.ts`: reads vitals (usually cached), calls `fetchReleases`, builds and validates the report, caches it only when GitHub answered. Handler `timelineHandler` in `instances.ts`, route `src/app/api/report/timeline/route.ts`, limiter `partsLimiter`.
- `src/components/reportParts.ts`: a `timeline` loader. The community and ecosystem loaders are shared per page, so the simulator and their sections cause one request each.
- `src/components/YearBarChart.tsx`: a small SVG bar chart with a screen reader table. `src/components/TimelineHistory.tsx`: the new part of the timeline card.
```ts
type ReleaseReport = { owner; repo; checkedAt; available: boolean; capped: boolean; undated: number; releases: { tag; name: string|null; publishedAt; prerelease; url: string|null }[] };
```
`capped` is true when GitHub returned 100 items before drafts were dropped. `url` is null when the tag is longer than 100 characters, because the link would be a guess.
Years are UTC. A release date later than the report time plus one day is treated as wrong and counted as undated.
