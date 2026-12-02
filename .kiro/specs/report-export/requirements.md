# Requirements: Full-report export

Before this feature a developer could download only `RESURRECT.md` (the next-steps checklist) and the recovery plan. This adds a download of the whole report as Markdown and JSON. It adds no accounts, no database and no background jobs, makes no network request, and does not change `/api/autopsy`, the status rules or the Revival Score.

## Requirement 1: What the files hold
1. `REPORT.md` SHALL hold the repository link, status, score and status reasons, vital signs, cause of death, time of death, what it was meant to do, what broke it, evidence, next steps and alternatives, from the report the page already has.
2. `REPORT.json` SHALL hold `exportVersion`, `generatedAt`, `source`, `notIncluded` (the same sentence as the Markdown note) and the report, which still passes `reportSchema`.
3. A missing value (push date, licence) SHALL read "unknown", never a guess.
4. WHEN the AI step failed, the Markdown SHALL say the written autopsy is unavailable, and SHALL NOT invent any autopsy text.
5. A complete project's score SHALL be named "Health score", as in `RESURRECT.md`.
6. Both files SHALL say plainly (in `NOT_INCLUDED`, shown as the "Not in this file" section in the Markdown and the `notIncluded` field in the JSON) that community fixes, the ecosystem record, the timeline and the recovery plan load separately and are not in them. The recovery plan has its own download.

## Requirement 2: Safety
1. Every piece of text from GitHub or the AI SHALL be one line, with links removed (`stripLinks`), tags and entities neutralised, Markdown characters escaped, and `@` unable to start a mention.
2. The only links SHALL be github.com repository addresses, and an alternative is a link only when it is verified.

## Requirement 3: UI
1. Two buttons, "Download full report (.md)" and "Download full report (.json)", SHALL sit beside the share button, and work when the AI step failed.
2. A status line SHALL say what was saved and that later sections are not in it.