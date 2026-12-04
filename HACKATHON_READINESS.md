# Hackathon readiness: Kiroween 2026, category Resurrection

Written 2026-12-01, updated 2026-12-02 after the report redesign. Check the dates against your own clock.

| What | When |
| --- | --- |
| Feature freeze (my own rule) | Dec 3, 23:59 IST |
| **Submission deadline** | **Dec 4, 2:00 pm Pacific = Dec 5, 3:30 am IST** |

The official rules page returned an error when I tried to read it, so the checklist below comes from the summary you gave me. Read the rules page yourself before you submit and fix anything that differs.

## 1. What is done and checked in this repository

| Item | State |
| --- | --- |
| Code builds | `npm run build` passes. `npm run typecheck` passes. All 2,816 tests in 170 files pass (latest commit). `npm run lint` has 0 errors and 3 warnings. |
| Report layout | Redesigned from approved mockups (`docs/mockups/plan-f4.html`): one sticky bar, cards in same-height rows, "Show more (n)" that opens one card at a time, two cards per row on a phone. Spec: `.kiro/specs/report-layout`. Screenshots: `docs/screenshots/`. Not seen by me on a real phone: Chrome headless cannot render below about 500px wide, so the phone width is covered by tests only. |
| Licence | MIT, `LICENSE` in the root, copyright 2026 saisasir. |
| `.kiro/` in the root and tracked by git | Yes. Not in `.gitignore`. Specs, steering, hooks, agents and the MCP config are all tracked. |
| No secrets in the repo | `.env` and `.env.local` are ignored. `.env.example` has empty values. The secret-guard hook found only fake test strings. |
| Third-party work disclosed | README, "Third-party work": `case-studies/co-revived` is a port of tj/co (MIT). The original notice is kept in its `LICENSE`. |
| Kiro usage written up | `docs/KIRO_WRITEUP.md` and the README section "Built with Kiro". Real usage only: specs, steering, hooks, two custom agents, MCP config. Powers were not used, and it says so. |
| Devpost text | `docs/DEVPOST.md`. |
| Honesty rule | Every new section shows "unknown" for missing data. Tests check this. |
| Rebirth page (`/rebirth`) | Built 2026-12-03. One repository in, a Markdown prompt for an external AI agent out (preview, copy, download), plus a workflow map with a ghost guide, a guided tour and a who-does-what view. It uses the real repository: its GitHub facts, activity numbers, a README excerpt, recent issue titles and the package names from the root dependency file. The Rebirth page reads no source code and no folder tree, and says so. The report's Code study reads up to 12 files of the default branch (Standard), or 30 or 50 on request (Deep and Extensive) (see section 6). Spec: `.kiro/specs/rebirth-prompt`. Mockup: `docs/mockups/rebirth-journey.html`. |

## 2. What only you can do

1. **Set `GITHUB_TOKEN`** in `.env.local` and in Vercel. A public read-only token is enough. Without it GitHub allows 60 requests an hour, and one report costs about 20, so three reports empty the budget. This is the most likely thing to break a live demo.
2. **Push** all local commits (`git push origin main`). On 2026-12-03, `main` matched `origin/main` with no local commits waiting. Run `git status -sb` again before you submit.
3. **Make the repository public** and open it in a private window to confirm you can see `.kiro/` and `LICENSE` without logging in.
4. **Deploy on Vercel** (section 3).
5. **Check the layout** at 375 px and at 1280 px wide, in light and dark mode. This is the one check I could not do for you at phone width (see the smoke tests below for what to look at).
6. **Record the video**, under 3 minutes (section 5).
7. **Submit on Devpost**: paste from `docs/DEVPOST.md`, add the live URL, the repository URL and the video link, and choose the category Resurrection.

## 3. Deploy checklist (Vercel)

1. Import the GitHub repository as a Next.js project. Keep the defaults.
2. Environment variables, for Production and Preview:
   - `GOOGLE_API_KEY` (from https://aistudio.google.com/apikey)
   - `GITHUB_TOKEN`
   - Optional: `AI_PROVIDER` (default `google`), `GOOGLE_MODEL` (default `gemini-3.1-flash-lite`), `DAILY_AI_LIMIT` (default 200).
3. Deploy. Then open:
   - `/api/ping` should return `{ "ok": true }`.
   - `/api/health` should say the GitHub token is set.

## 4. Smoke tests on the live site

Do these on the deployed URL, not on localhost. Tick each one.

- [ ] Home page loads. The three example graves are listed.
- [ ] `atom/atom`: report loads. Status is dead. The simulator is in the Tools group, and the Simulator button in the bar scrolls to it.
- [ ] `douglascrockford/JSON-js`: status is complete. No simulator. The calm layout shows.
- [ ] A repository you have not tried: the loading text shows, then the report.
- [ ] The community, ecosystem and recovery plan sections each load or show a clear message with a next step.
- [ ] Code study card: the coverage line says how many files it read, the entry points list says which were read, and "Download CODE_STUDY.md" downloads a file that starts with "# Code study:" and has a "Not read" table.
- [ ] A package repository (for example `tj/co` or a small npm library) shows a package in the ecosystem record, with a link to its registry page.
- [ ] `/checkup`: paste `{ "dependencies": { "left-pad": "^1.3.0" } }`, press Scan. Rows stream in, each with a class and a recommendation, and "Copy share link" and "Download TRIAGE.md" appear when it ends.
- [ ] `/checkup` with a GitHub URL (for example a small npm library): the root manifest is read and scanned. A private-looking package is labelled, not sent.
- [ ] `/rebirth` with `tj/co`: the facts load, then "Reading the dependency files..." clears, and Generate Rebirth Prompt turns on. The preview names `tj/co`, shows its README excerpt, and Copy and Download .md both work. The file name is `seance-rebirth-prompt-tj-co.md`.
- [ ] `/rebirth` workflow map: stage 1 shows the real stars and forks, stage 2 shows this repository's evidence, stage 3 says "not read by Séance" for the folder tree and source code, and stages 4 to 8 show only example kinds. The Who does what view opens, and a stage chip jumps back to the journey. Check light mode, dark mode and a phone width.
- [ ] Report page: "Download full report (.md)" and "(.json)" both download, and the .md says what is not in it.
- [ ] Report page: the alternatives comparison, the release list in the timeline and the 10-section recovery plan load or show a clear message with a next step.
- [ ] A bad URL (`https://example.com/x/y`) shows an error that says what to do next.
- [ ] A repository that does not exist shows "No body found at that address".
- [ ] Download `RESURRECT.md`, and the recovery plan as `RECOVERY_PLAN.md`.
- [ ] Share link: copy it, open it in a private window, the report appears.
- [ ] Keyboard only: tab to the form, submit, tab through the report. Focus is always visible.
- [ ] Dark mode switch (bottom right) works on both pages, does not cover any button, and the cards are in the same order in both modes.
- [ ] The bar stays on screen while you scroll, and the jump button for the part you are reading is selected.
- [ ] "Show more (n)" opens a card across the row. Opening a second card closes the first. This includes "See the 7 parts" on the score tile and "Show more" on the cause and time tiles.
- [ ] Community fixes: "Show more" shows the pull requests and the forks as cards in rows.
- [ ] 375 px wide: no sideways scrolling, two cards in each row, the tombstone and the score tile fit, and an open card takes the whole row.
- [ ] If the AI quota is used up, an example grave (atom/atom, ariya/phantomjs, JSON-js) shows its saved report with a note that gives its date. Any other repository shows the numbers and says the AI notes are unavailable. Both are designed behaviour, not a bug. Run `npm run samples` once with a working key if you want the saved reports refreshed.

## 5. Video script, under 3 minutes (about 400 spoken words)

1. **0:00 to 0:20, the problem.** "You find a useful library. The last commit was in 2016. Is it dead, finished, or just slow? Séance answers that."
2. **0:20 to 0:50, the autopsy.** Paste `ariya/phantomjs`. Show the status, the reasons and the Revival Score. Press "See the 7 parts". Say: "Every number comes from GitHub. The AI writes the story, and code checks it."
3. **0:50 to 1:15, the honesty.** Point at a value that says "unknown". "If a source does not answer, Séance says so. It never guesses."
4. **1:15 to 1:45, the resurrection.** Press Simulator in the bar. In the simulator, tick the license, passing CI and a fresh commit. Show the score rise. "This is arithmetic on the visible rules, labelled hypothetical, and test coverage says 'not measured'."
5. **1:45 to 2:10, the evidence.** Show the timeline, community fixes and the ecosystem record. "Dated facts, labelled readings, real advisories with links."
6. **2:10 to 2:35, the recovery plan.** Draft the plan. Show one action and its evidence IDs. "Code removes any action that cites evidence that does not exist."
7. **2:35 to 2:55, Kiro.** Show `.kiro/`: specs, steering, hooks, the two review agents. "The security reviewer failed my first plan. The fix is in the repository."
8. **2:55 to 3:00, close.** Show the tj/co case study: "I used Séance to diagnose a dead library, then revived it."

Rehearse once with a stopwatch. Do not record on a repository that has never been loaded, because a cold report can take longer.

## 6. Not built, and not claimed

- A "clinical mode" (a neutral look).
- Automated responsive-layout tests (Playwright).
- An installed-versus-latest list of the repository's own dependencies in the ecosystem record. PyPI downloads read "unknown".
- The archive date. GitHub's API gives only a yes or no, and Séance does not read the web page that shows the date.
- Streaming of the main report (only `/checkup` streams).
- In the Code study: AI analysis of the code, mapping generated output to its source, Go, Rust and Python entry points beyond file-name conventions, and Cargo or Lerna workspaces. It extracts JavaScript, TypeScript and Python symbols only. The Rebirth prompt tells an external AI agent to read more, and the map says "not read by Séance".

The app, the README and the Devpost text do not claim any of these.

## 7. Known limits, left for after the hackathon

- The rate limit keys on the first `x-forwarded-for` entry, which a caller can set. On Vercel the platform sets it, so the risk is low there.
- One uncached ecosystem record can make up to 19 registry requests, each with its own 10 second timeout, and there is no overall deadline.
- The limiter's map is pruned only past 10,000 keys.
- `autopsyService.ts` logs the provider's error detail without the plain-word check that the plan service has.
- Each serverless instance keeps its own cache, rate limit and daily AI count.

## 8. If something breaks on the last day

- Revert to the last commit that passed: `git log --oneline`, then `git revert <commit>`. Do not force-push.
- If the AI key is out of quota, the three example graves still show their saved reports. Record the video on one of them.
- If GitHub rate-limits you, wait a few minutes or set `GITHUB_TOKEN`.