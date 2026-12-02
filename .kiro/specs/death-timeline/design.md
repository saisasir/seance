# Design: Death timeline

`src/lib/timeline.ts` is a pure function, `buildTimeline(vitals)`, with a Zod-free typed result. `src/components/DeathTimeline.tsx` renders the dated events in the Tools group (three events first, and "Show more" opens the rest and the undated facts). The readings of the commit sample (`CommitReadings`) sit under the commits-per-year chart in the "timeline" section. There is no service, no route and no new GitHub call, so the section count stays at 15.

```ts
type TimelineEvent = { id: "created"|"last-commit"|"last-release"|"last-merge"|"last-push"; date: string; label: string; source: string };
type Undated = { id: "archived"|"release"|"merge"|"commit"; text: string };
type Trend = { id: "busiest-year"|"latest-year"|"direction"; text: string };
type Timeline = { events: TimelineEvent[]; undated: Undated[]; quiet: string; trends: Trend[]; basis: string };
```

Dates: a field is used only when it matches `YYYY-MM-DD` and is a real calendar day. Order: by date, then by the fixed id order above.

Release history, issue dates and the date of archiving are not in the vital signs, so they are not shown. A later change could add GitHub's releases list.

## Tasks
See tasks.md.