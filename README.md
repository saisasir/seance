# Séance

Séance turns any public GitHub repository into an autopsy report, so you can tell in a minute whether an abandoned project is worth depending on, forking, or reviving.

## The problem

Developers often find a useful library that has gone quiet. Before depending on it, they have to read the commit log, the issue tracker and the README to guess whether the project is dead, finished or just slow. That takes time, and the answer is easy to get wrong. A quiet repository is not always dead: a finished utility is complete, and a bot can make a dead repository look busy.

Séance gathers the public facts, applies fixed rules to them, and writes a report that cites its evidence.

## Screenshots

The report for [atom/atom](https://github.com/atom/atom), from its saved example report (the page says so at the top). Same order and same cards in both modes.

| Light | Dark |
| --- | --- |
| ![The Séance report in light mode: parchment, black frames, pastel tiles](docs/screenshots/report-light.png) | ![The Séance report in dark mode: a Halloween night with violet frames and orange buttons](docs/screenshots/report-dark.png) |

The design mockups, from the first idea to the approved one, are in [`docs/mockups`](docs/mockups). More in the demo video.

## Features

- **Status:** every repository is classified as **alive**, **complete** (quiet but finished) or **dead**, with the reasons listed. Dead reports also get a small tombstone in the certificate header.
- **Revival Score:** a 0 to 100 score from seven visible parts: recent human commits, issue responsiveness, active forks, license, backlog, not being archived, and CI status. Each part shows its points.
- **Honest data:** bot commits are ignored for dates and counts, the sample size is shown, and sample limits are called out. Renamed repositories show their canonical name, and forks link to their parent.
- **AI autopsy with checks:** an AI model (Google Gemini by default, or Claude) writes the cause of death, the resurrection steps and the evidence. Code then checks the output: a made-up time of death becomes "unknown", every other date in the text that GitHub did not give becomes "unknown" too, and suggested alternatives are kept only if GitHub search finds them.
- **Death timeline:** under the commits chart, a list of dated facts from GitHub (created, last commit by a person, latest release, last merged pull request, last push) in order, then what has no date (archived, none found, unknown), then readings of the commit sample, labelled as inferred. It never states a date of death.
- **Code study:** a folder map, stack, entry points, key symbols, license and dependencies, read from up to 12 files of the default branch (Standard), or 30 (Deep) or 50 (Extensive) when you press a button. It reads the packages of an npm or pnpm monorepo too, one package manifest at a time, and labels each entry point confirmed (declared in a manifest and in the file list), inferred (a framework convention) or uncertain. Each symbol names its file and line. A byte budget and a time limit stop a study, and the report says which files were skipped. Every entry point and selected file that was not read is listed with the reason, and the report says how much it read. Nothing is run or installed, and file text is shown as plain text only. Download it as `CODE_STUDY.md`.
- **Community fixes waiting:** open pull requests and forks that change source, tests or dependencies, with what changed and why it matters. Bots, drafts and docs-only changes are left out. The page recommends reviewing pull requests, adopting a fork, or neither, and says what it could not check.
- **Ecosystem record:** what [deps.dev](https://deps.dev) and npm say about the packages this repository publishes: latest version and its age, deprecation, known security advisories (linked to OSV), licence, weekly npm downloads, and the OpenSSF Scorecard. A value a source did not give reads "unknown", never zero, and the page never says "safe".
- **Recovery plan:** a button drafts a plan from the evidence above. Every action cites evidence IDs that code wrote, and code removes any action that cites something that does not exist, any link and any invented pull request number. Download it as `RECOVERY_PLAN.md` or JSON.
- **Resurrection simulator:** for a dead project, tick the fixes you would make (a license, passing CI, fresh activity, a smaller backlog, unarchiving) and see what the same score rules would give. It runs in your browser, labels the result hypothetical, and says that test coverage is not measured. It never changes the real score.
- **Living alternatives, compared:** each verified alternative is shown with its last push, latest release, licence, stars and whether it is archived, with "may suit you" and "may not suit you" lines built by code from those facts. A value GitHub did not give reads "unknown".
- **Community-maintained forks:** a fork that is ahead of the original with real source changes and was pushed in the last 180 days is shown as its own finding, with the facts and no claim that it is a successor.
- **Release history and decline visuals:** the timeline lists releases (latest 100), and shows releases per year, human commit authors per year (from the commit sample), and dated facts for issues and pull requests. It says plainly that GitHub does not give the date a repository was archived.
- **More simulator scenarios:** adopt a community fork, and two risk-only scenarios (update dependencies, replace deprecated libraries) that change no score, plus a "remaining risks and next steps" panel. All hypothetical.
- **A 10-section recovery plan:** summary, root causes, current state, priority actions, migration, testing, deployment, roadmap, risks and a decision. Every item cites evidence IDs, code drops any it cannot match, and a section with nothing valid says "Not enough evidence was collected for this section." The decision can never contradict the code's own recommendation.
- **Dependency check-up (`/checkup`):** paste or choose a `package.json`, `package-lock.json`, `requirements.txt` or `pyproject.toml`, or give a GitHub URL. Each package is classed Healthy, Finished-Stable, Watch, Critical or Unknown, with Keep, Upgrade, Monitor, Adopt Fork or Migrate, from deps.dev, OSV and npm, and up to 10 of the riskiest get a deep GitHub check. Results stream in, can be shared as a link (names and versions only) and downloaded as `TRIAGE.md`. Unknown is never shown as healthy, and private or local packages are never sent anywhere.
- **Rebirth brief (`/rebirth`):** enter one repository and get a Markdown prompt for an external AI coding agent (for example Claude Code or Kiro). It asks the agent to judge whether the project is abandoned, inactive, finished, underutilized or unknown, to find reusable code, algorithms and architecture with exact file paths, to match them to current problems with dated sources, to score each opportunity on six weighted dimensions (popularity is not one of them), and to draft a product blueprint. The prompt states only what Séance verified: the GitHub facts (counts are labelled current, a missing value reads "Unknown"), the repository's own activity (commits per year, backlog, unanswered issues), a short README excerpt, the newest issue titles and the package names from the root dependency file. It flags a missing or unidentified license as a reuse blocker. Text written by strangers (description, README, issue titles, package names) sits in fenced blocks marked as untrusted data. Preview it, copy it, or download `seance-rebirth-prompt-<owner>-<repo>.md`. Below it, a **workflow map** walks through the eight stages: a ghost guide glides along the track and says each stage's one line, each stage has an animated picture of what to look for (strata and a lens for the code dig, assets rising from the ground, evidence flowing to a scale, blocks snapping into a blueprint), and a guided tour steps through them. A second view, **Who does what**, shows the three lanes (you, Séance, the external AI) and where Séance's part ends. It is labelled a planned workflow: Séance does not run the investigation, and the map shows no findings, scores or progress. The six score dimensions appear as weights only. Animation is a set of one-time reveals plus a few quiet loops, and it is all switched off for readers who ask for less motion. It reuses `POST /api/vitals`, so it adds no route, no AI call and no storage.
- **Downloads and sharing:** a `RESURRECT.md` checklist, the whole report as `REPORT.md` or `REPORT.json` (the sections that load later are not in it, and the file says so), the recovery plan as `RECOVERY_PLAN.md` or JSON, and a share link that regenerates the report.
- **Example graves:** three one-click examples: atom/atom and ariya/phantomjs (dead) and douglascrockford/JSON-js (complete). Each has a saved report in `src/lib/sampleReports/`, generated from live GitHub data and the AI on 2026-11-30. A saved report is served when the live request fails because GitHub cannot be reached, the daily AI budget is used up, or the AI is out of quota or down, so a demo never ends on a page with no notes. The page says it is a saved copy and gives its date. Any other repository whose AI step fails gets the live numbers without the AI-written sections. The saved reports are a snapshot, so they can go out of date. Run `npm run samples` to refresh them.
- **A report you can scan:** one bar stays on screen while you scroll, with the status, the score, the date and jump buttons, and the button for the part you are reading is selected. The cards sit in groups (Health, The fix, People & packages, Tools, More), three to a row on a wide screen and two on a phone, all the same height in a row. Each card shows a short version and a **Show more (n)** button that says how many things it holds back. Pressing it opens that card across the row, and opens only one card at a time. What a short version leaves out is still in the page for screen readers, and it opens with the card.
- **Dark mode:** a switch on both pages turns the parchment case file into a Halloween night: black and violet paper, orange pumpkins, bats, a moon, and cobwebs. It follows your system setting the first time, and your choice is saved in your own browser only.
- **Accessible:** keyboard navigation, visible focus, reduced-motion support, and text alternatives for every chart and gauge.

## Run locally

Requirements: Node.js 20.9 or newer, and npm.

```bash
npm install
cp .env.example .env.local   # then fill in the values (see below)
npm run dev
```

Open http://localhost:3000, paste a GitHub repository URL, and press Summon. Without a working AI key, a report still shows the numbers, the status and the evidence, with a notice that the AI-written sections are unavailable. The example graves also run live when everything works, so they need the AI key like any other repository (see Features for when their saved reports step in). To refresh the saved reports, set the key and run `npm run samples`, then review the three files in `src/lib/sampleReports/`.

The default AI provider is Google Gemini, which has a free tier:

1. Create a key at https://aistudio.google.com/apikey.
2. In `.env.local`, set `GOOGLE_API_KEY` to that key. `AI_PROVIDER=google` and `GOOGLE_MODEL=gemini-3.1-flash-lite` are the defaults.
3. Restart `npm run dev`.

On the free tier, Google may use prompts and responses to improve its products. Check Google's current terms before sending private code or data.

To use Anthropic instead, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`. Anthropic's API needs paid credit.

## Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_PROVIDER` | No | `google` | AI service for autopsies: `google` or `anthropic`. |
| `GOOGLE_API_KEY` | Yes, when `AI_PROVIDER=google` | none | Google AI Studio key. Never commit it. |
| `GOOGLE_MODEL` | No | `gemini-3.1-flash-lite` | Gemini model used for autopsies. It is free of charge on the free tier. |
| `ANTHROPIC_API_KEY` | Yes, when `AI_PROVIDER=anthropic` | none | Anthropic API key. Never commit it. |
| `ANTHROPIC_MODEL` | No | `claude-haiku-5-5` | Claude model used when `AI_PROVIDER=anthropic`. |
| `GITHUB_TOKEN` | Strongly recommended | none | GitHub token for GitHub API calls. Without it GitHub allows about 60 requests an hour. A public read-only token is enough. |
| `DAILY_AI_LIMIT` | No | `200` | Maximum AI calls per UTC day on each server instance. `0` turns AI off. |

Secrets come only from environment variables. Put local values in `.env.local`, which git ignores. `.env.example` lists the names with empty values.

## Data privacy

- **What the AI provider receives:** only public GitHub facts about the repository you ask for: its name and description, commit dates, issue and pull request counts and the other numbers shown on the report, the README text (cut to 6,000 characters), and up to 15 recent issue titles (300 characters each). Nothing from your machine or account is sent.
- **What Séance keeps:** it has no database, no accounts and no files it writes. A finished report sits in the server's memory for 10 minutes so a repeat request does not cost another AI call, then it is dropped. A restart clears it sooner. Your host, for example Vercel, keeps its own request logs under its own policy.
- **Google's free tier:** with `AI_PROVIDER=google` on the free tier, Google may use prompts and responses to improve its products. The data sent is public, but check Google's current terms. If you use Anthropic, check its terms instead.
- **Keys:** `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` live only in environment variables. They are never in the code, never sent to the browser, and never logged. `/api/health` reports only whether `GITHUB_TOKEN` is set.
- **The Rebirth page:** it asks the same two routes as the report (the repository facts, then the root dependency files) and sends nothing else. The prompt and the map are built in your browser from those answers. The Rebirth page reads no source code and no folder tree.
- **Registries:** the ecosystem record sends the repository's owner and name to deps.dev, and the names of the packages it found to deps.dev and npm. Nothing else leaves the server. A registry answer is kept in memory for 6 hours, a finished record for 30 minutes.
- **The recovery plan:** it sends the AI provider the same public facts as the autopsy, as a list of numbered evidence lines. It sends no text a stranger wrote except what the autopsy already sends. It reads only what is already in the server's cache, so it starts no extra request to GitHub or a registry.
- **In your browser:** the dark mode choice is saved in your own browser's local storage, and nowhere else.

## Deploy on Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project**, import the repository, and keep the default Next.js settings.
3. Under **Environment Variables**, add `GOOGLE_API_KEY` (or `AI_PROVIDER=anthropic` with `ANTHROPIC_API_KEY`), `GITHUB_TOKEN`, and optionally `GOOGLE_MODEL`, `AI_PROVIDER`, and `DAILY_AI_LIMIT`. Set them for Production and Preview.
4. Deploy. Check the service is up at `/api/ping`, which returns `{ "ok": true }`. `/api/health` also reports whether `GITHUB_TOKEN` is set.

Note: each serverless instance keeps its own cache, rate limit and daily AI count. The daily limit is therefore a per-instance ceiling, not a global one.

## Limitations

- **Samples, not full history:** each report reads the newest 100 commits, the newest 30 issues, and up to 100 open pull requests. It also reads the 30 most recently closed pull requests (for merge dates) and the 5 latest CI runs. A busy repository's older history is not seen, and the report says when a limit was reached.
- **README phrase matching is approximate:** phrases such as "deprecated" or "moved to" are matched with fixed rules. A README can mislead the rules, in either direction.
- **The AI check verifies numbers, not meaning:** code checks that dates and figures match the data and that suggested alternatives exist on GitHub. It cannot check that the AI's explanation is right, so read the cause of death as a well-sourced opinion.
- **CI status reads GitHub Actions only:** projects that use other CI services show CI as unknown.
- **Per server instance:** the report cache, the rate limit (10 requests a minute per IP) and the daily AI cap are kept in each server instance's memory. On a serverless host with several instances, the daily cap is a ceiling per instance, not one global number.
- **No archive date:** GitHub's API says only whether a repository is archived, not when. The repository's web page shows the date, but Séance does not read web pages, so it shows none. The timeline cannot place the archive in time either. Its releases are the latest 100, and its trends are readings of at most 100 commits. The issue and pull request visuals are dated facts, not a history, because a history would cost more GitHub calls.
- **Not built:** a neutral "clinical" look, automated responsive-layout tests (Playwright), and, in the Code study, AI analysis of the code, mapping generated output to its source, and Python, Go or Rust entry points beyond file-name conventions (the Rebirth page asks an external AI agent to read the code). PyPI download counts read "unknown".
- **The ecosystem record covers published packages:** it describes the packages deps.dev maps to the repository, at most 3 of them (a package named like the repository comes first, then npm, PyPI and the other registries), and the latest version of each. deps.dev also maps packages that other people built from copies of the repository, so open a package page before you trust a name. It does not check the dependencies listed in the repository's own manifest. Weekly downloads exist for npm only, so they read "unknown" for other registries. A repository with no mapped package says so, which does not prove it has none.
- **The recovery plan is an opinion:** code checks every citation, date and pull request number, but it cannot check that the advice is good. One plan costs one to two AI calls and counts against the daily limit. The plan route is limited to 5 a minute per IP and 12 a minute across all callers.
- **Public repositories only:** private repositories are not supported.

## Run the tests

```bash
npm test            # all unit, component and property tests (Vitest and fast-check)
npm run typecheck   # TypeScript, strict mode
npm run build       # production build
```

There are 170 test files and 2,816 tests, as of the latest commit, and `npm run lint` reports 0 errors. The tests never reach the network. GitHub, GitHub search and the AI providers are all replaced with fakes.

To check real repositories against the live GitHub API, run the benchmark. It needs `GITHUB_TOKEN` in `.env.local` or the shell. It makes no AI calls.

`benchmark/repos.json` holds 15 repositories, 5 for each status. Every row has an expected status and a dated note saying where the label came from. On 2026-11-30 all 15 matched, with 0 errors. How much that proves depends on the row:

- **Independent (3):** `atom/atom`, `ariya/phantomjs` and `palantir/tslint`. Their maintainers archived them on GitHub, so these labels do not come from reading Séance's signals. They are also the easiest case, because the rules call every archived repository dead.
- **A consistency check, not an independent test (3):** `jaredreich/pell`, `spencertipping/jit-tutorial` and `ruanyf/webpack-demos`. These labels were chosen from the same kinds of signals Séance reads (last commit, open issues and pull requests, archived or not), so a match shows the rules agree with themselves. The `ruanyf/webpack-demos` label was chosen by the assistant.
- **The other 9:** labeled by the project owner after checking the repository on GitHub, 2026-11-30.

Fifteen repositories is a small sample, so read this as a sanity check, not proof of accuracy.

```bash
npm run benchmark -- zenazn/goji atom/atom
```

## Resurrection case study: tj/co

To test the idea on a real dead project, Séance diagnosed [tj/co](https://github.com/tj/co), the generator-based async library with 11,823 stars and no human commit since 2016-10-17.

- **Diagnosis:** dead, evidence medium, Revival Score 46/100. The coroner's cause of death is that `async`/`await` made the library unnecessary. See [`case-studies/co/DIAGNOSIS.md`](case-studies/co/DIAGNOSIS.md) and the saved report.
- **Revival:** [`case-studies/co-revived`](case-studies/co-revived) is a typed, dependency-free port. It keeps the original behavior (all 11 original test files, ported, pass) and fixes defects found by reading the source. 13 new tests cover the fixes, and 10 of them fail on the 2016 code.
- **Honest limits:** it is a case study, not a published package, and for new code the guide in its README says to use `async`/`await`. Séance suggested no alternatives for `co`, so none are listed.

## Built with Kiro

This project was built with [Kiro](https://kiro.dev), in spec-driven steps:
- **Specs (25), in [`.kiro/specs`](.kiro/specs):** one folder per feature, each with requirements (or a bug-fix analysis), a design and a task list: `core-engine`, `ai-autopsy`, `seance-ui`, `status-and-hardening`, `pulls-disabled-404-fix`, `readme-signal-precision`, `deprecated-signal-precision`, `signal-depth`, `community-fixes`, `recovery-architect`, `ecosystem-record`, `death-timeline`, `resurrection-simulator`, `report-layout`, `reliability-retry`, `alternatives-comparison`, `community-maintained`, `timeline-history`, `simulator-scenarios`, `recovery-plan-sections`, `dependency-checkup`, `report-export` and `lint-setup`, plus `own-dependencies` and `rebirth-prompt` (built on 2026-12-03). All of these were built during the Kiroween week, and each records the places where the finished code differs from the first design.
- **Steering (4), in [`.kiro/steering`](.kiro/steering):** `product.md` (scope and the honesty rule: show "unknown", never invent facts), `tech.md` (stack, server-only secrets, typed errors), `voice.md` (the coroner voice, with a next step in every error) and `external-apis.md` (rules for every call to GitHub, deps.dev, npm and the AI providers: fixed hosts, timeouts, validation, safe logs, caching). It loads only when a file in `src/server` is open.
- **Custom agents (2), in [`.kiro/agents`](.kiro/agents):** `security-reviewer` reads a diff and reports PASS, PASS WITH NOTES or FAIL against a checklist (secrets, SSRF, prompt injection, output safety, abuse and cost). `test-reviewer` maps every acceptance criterion and correctness property of a spec to tests and proposes deliberate bugs to try. Both are read-only: they never edit a file.
- **Hooks (4), in [`.kiro/hooks`](.kiro/hooks):** on every file save, `test-on-save` runs the related tests, `voice-check` checks UI text against the voice rules, `secret-guard` scans for hard-coded secrets, and `lint-on-save` runs ESLint on the saved file and reports only errors.
- **MCP (GitHub):** [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) connects Kiro to GitHub's MCP server. It reads its token from an environment variable, so no token is in the file.
- **Property-based testing, with deliberate-bug checks:** the pure rules in `src/lib` are tested with fast-check properties. After each feature, the code was broken on purpose, one rule at a time, to confirm that a test fails. The recovery plan went through three rounds of such checks, 34 in all (5, 17 and 12, recorded in `.kiro/specs/recovery-architect/tasks.md`), and every one was caught. The other specs record their checks in their own `tasks.md` files. (A 14th simulator change was one no test can see, because the code around it makes it a no-op, so that code was removed.) Two reviews found real defects that the first round of tests missed. See [How I used Kiro](docs/KIRO_WRITEUP.md).
- **Not used:** Kiro powers.
For the full story, including what the hooks caught and what did not work, read [How I used Kiro](docs/KIRO_WRITEUP.md).

## Third-party work
The `case-studies/co-revived` folder is a port of [tj/co](https://github.com/tj/co) 4.6.0 (MIT, Copyright (c) 2014 TJ Holowaychuk). The original copyright notice is kept in `case-studies/co-revived/LICENSE`. It is a case study that Séance's own report pointed to, written for this project. It is not part of the web app. Everything else in this repository is original work for this project, built with the packages listed in `package.json`. The data comes from the GitHub, deps.dev and npm public APIs.

## License
MIT. See [LICENSE](LICENSE).
