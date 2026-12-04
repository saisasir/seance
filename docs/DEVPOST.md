# Séance: Devpost submission text

Paste each section into the matching Devpost field. Lines marked **YOU** need a value only you have. Everything else is checked against the code in this repository.

**Category:** Resurrection
**Tagline:** Paste a GitHub URL. A spooky coroner tells you whether the project is dead, finished or just slow, and what it would take to bring it back.

## Inspiration
Every developer has found a useful library that has gone quiet. Is it dead, finished, or just slow? Answering means reading commit logs, issues and READMEs, and the answer is easy to get wrong. A bot can make a dead repository look busy, and a finished utility can look abandoned. I wanted a tool that reads the public facts, applies fixed rules, and says plainly what it does not know.

## What it does
Paste a public GitHub repository URL and Séance writes an **Autopsy Report**:
- **Status:** alive, complete (quiet but finished) or dead, with the reasons and how strong the evidence is.
- **Revival Score, 0 to 100:** seven visible parts, each with its points. For a dead project, a **resurrection simulator** lets you tick the fixes you would make (license, passing CI, fresh commit, a smaller backlog) and see what the same rules would give. It is labelled hypothetical, and it says that test coverage is not measured.
- **Cause of death, what it was meant to do, what broke it, and next steps**, written by an AI model, then checked by code. An invented date becomes "unknown", and suggested alternatives stay only if GitHub search finds them.
- **Alternatives compared from data, community-maintained forks, release history, three more simulator scenarios and a 10-section recovery plan.** Every line is built by code from collected facts or cites evidence IDs that code checks. A missing value says "unknown".
- **Dependency check-up (`/checkup`):** paste a `package.json`, lockfile, `requirements.txt` or `pyproject.toml`, or a GitHub URL, and get each package classed Healthy, Finished-Stable, Watch, Critical or Unknown with a recommendation. Unknown is never shown as healthy.
- **Rebirth brief (`/rebirth`):** pick one repository and get a Markdown prompt for an external AI coding agent (preview, copy, download). It asks the agent to judge whether the project is abandoned, inactive, finished or underutilized, to find reusable code with exact file paths, to match it to current problems with dated sources, and to draft a blueprint. The prompt is built from what Séance verified for that repository: its GitHub facts, commits per year, backlog, a README excerpt, recent issue titles and the package names from the root dependency file. A workflow map shows the eight stages with a ghost guide and a guided tour, and says plainly that Séance has not run the analysis. The report's Code study reads up to 12 files and lists what it did not read.
- **Downloads:** the whole report as Markdown or JSON, `RESURRECT.md`, and the recovery plan.
- **Code study:** a folder map, stack, entry points, key symbols, licence and dependencies from up to 12 files of the default branch (Standard), or 30 or 50 on request (Deep and Extensive), including the packages of an npm monorepo. Entry points are labelled confirmed, inferred or uncertain, each symbol names its file and line, and every file that was not read is listed with the reason.
- **Death timeline:** dated facts from GitHub, then what has no date, then readings of the commit sample, labelled as inferred. It never states a date of death.
- **Community fixes waiting:** open pull requests and forks that change real code, with what changed and why it matters.
- **Ecosystem record:** what deps.dev and npm say about the packages the repository publishes: latest version and age, deprecation, known security advisories, licence, weekly downloads and the OpenSSF Scorecard.
- **Recovery plan:** an AI plan where every action cites evidence that code collected. Code removes any action that cites something that does not exist. Download it as `RECOVERY_PLAN.md`.
- **A report you can scan:** one bar stays on screen with the status, the score and jump buttons. Cards sit in rows of the same height, three to a row on a wide screen and two on a phone. Each shows a short version, and "Show more (n)" opens one card at a time. Light mode is a parchment case file, and dark mode is a Halloween night.

The rule that shapes all of it: **Séance never invents a fact.** If a source does not answer, the page says "unknown". A failed request is never shown as zero, and the page never says "safe".

## How I built it with Kiro
- **Specs:** 26 folders in `.kiro/specs`. All but one (`pulls-disabled-404-fix`) have requirements, a design and tasks. The six built this week (`community-fixes`, `recovery-architect`, `ecosystem-record`, `death-timeline`, `resurrection-simulator` and `report-layout`) each record where the finished code differs from the design.
- **Steering:** four files. `product.md`, `tech.md` and `voice.md` set scope, the honesty rule and the coroner voice. `external-apis.md` loads only when I edit `src/server`, and holds the rules for every outbound call.
- **Hooks:** four, on every file save: run the related tests, check UI text against the voice rules, scan for secrets, and lint the saved file.
- **Custom agents:** `security-reviewer` and `test-reviewer`, both read-only. The security review failed the first recovery plan with a high finding (AI text could end up in an evidence ID). The fix was to build IDs in code. The test reviewer's findings for the recovery plan (18 missing or weak cases) each got a test.
- **Property tests and deliberate bugs:** the pure rules are tested with fast-check. After each feature I broke the code on purpose, one rule at a time, to prove a test fails. The recovery plan went through three rounds of these checks, 34 in all, and every one was caught.
- **MCP:** the GitHub MCP server is configured in `.kiro/settings/mcp.json`.

## Resurrection case study
Séance diagnosed [tj/co](https://github.com/tj/co) as dead (score 46 of 100, no human commit since 2016). `case-studies/co-revived` is a typed, dependency-free port with the original behaviour (all 11 original test files, ported, pass), plus fixes for defects found by reading the source. 13 new tests cover the fixes, and 10 of them fail on the 2016 code. The port keeps the original MIT notice. It is third-party work and is not part of the web app.

## Challenges
- **Honesty under failure.** Seven sources can each fail alone. Each answer is one of three states, `ok`, `not found` or `unavailable`, and the page treats them differently.
- **Keeping the AI on a leash.** The model may only cite evidence IDs that code wrote, and may not add links, dates or pull request numbers that are not in the data.
- **Free-tier limits.** Without a GitHub token the API allows 60 requests an hour, so every report is built to stay inside a budget, and the page says when a cap was reached.

## Accomplishments
- More than 2,800 automated tests, and ESLint with no errors, and no network access in any of them.
- Every AI claim traceable to a fact that code collected.
- A report that says "unknown" instead of guessing.

## What I learned
Writing the spec first, then deliberately breaking the code to see the tests fail, found more real bugs than reading the code did. Two independent reviewers (security and tests) each found issues that I had missed.

## What's next
A neutral "clinical" look, automated responsive-layout tests, AI analysis of the code study's output, and an archive date (GitHub's API gives only a yes or no, and Séance does not read the web page that shows the date). None of these is built, and the app does not claim them.

## Built with
Next.js (App Router), TypeScript (strict), Tailwind CSS, Zod, Vitest, fast-check, Google Gemini (default) or Anthropic Claude, the GitHub REST API, deps.dev, npm, Kiro.

## Links
- **Live app:** https://seance-mauve.vercel.app (pages: `/`, `/checkup`, `/rebirth`; health check at `/api/ping`).
- **Code:** https://github.com/saisasir/seance (it must be public, with `.kiro/` in the root and the MIT licence).
- **Video:** **YOU:** paste the link (under 3 minutes).
- **Screenshots:** `docs/screenshots/report-light.png` and `docs/screenshots/report-dark.png` (live captures of the atom/atom report), if Devpost asks for images.