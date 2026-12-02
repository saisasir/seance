# Design: Full-report export

| File | Role |
| --- | --- |
| `src/lib/reportExport.ts` | `buildReportMd`, `buildReportJson`, `mdLine`. Pure. Reuses `textSafety.stripLinks`. |
| `src/components/ReportActions.tsx` | `FullReportDownloads`, mounted in `DeathCertificate` beside `ShareButton`. |

Properties: P1 `mdLine` leaves no raw link, tag, newline or mention for any text (fast-check). The JSON round-trips through `reportSchema`. Example tests cover the AI-failed report, unknown values, unverified alternatives, and hostile text in the cause of death.

Limit: sections loaded by their own routes are not included. Including them would mean waiting on slow sources before a download, and the file says so instead.