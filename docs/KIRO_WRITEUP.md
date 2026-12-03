# How I used Kiro

## Kiro IDE (and what I did not try)

I used Kiro IDE only. I did not try Kiro CLI, Kiro Web or Kiro Crew. Everything Kiro-related is in [`.kiro/`](../.kiro): specs, steering, hooks, two custom agents and an MCP config. The bug-fix spec also holds Kiro's own task records, including property-test results.

## Spec-driven development

I wrote 26 specs in total. The first 14 are described in this section and in "The Kiroween week": 8 before the Kiroween week and 6 during it. Nine more came on 2026-12-02 (see "Last-day additions" below), and three on 2026-12-03: `rebirth-prompt`, `own-dependencies` and `code-study`. Of the first 14, three were the first build: `core-engine` (GitHub data, score, API), `ai-autopsy` (prompt, safety checks, RESURRECT.md) and `seance-ui`. The other five each came from a real problem:

- `status-and-hardening`: renamed repos, forks and a daily cap.
- `pulls-disabled-404-fix`: repos with pull requests turned off failed with a 502.
- `readme-signal-precision`: zenazn/goji was called dead because its README said "superseded by".
- `deprecated-signal-precision`: a README calling one install method deprecated made a live project look dead.
- `signal-depth`: more signals and a seven-part score.

The order was spec, then tests, then code, but only from `readme-signal-precision` onward. There, 47 of 104 new tests failed before the fix, for the expected reasons. The bug-fix spec wrote a failing test first too. The first two specs wrote code first and tests second.

Spec-first was slower at the start, but it caught bugs early. Later specs edited earlier ones with "was / now" notes, so the specs stayed accurate.

## Steering
Four files. The first three are older; `external-apis.md` is new.

- `product.md`: no login, no database, two pages, and never invent facts. Show "unknown" instead.
- `tech.md`: stack, server-only secrets, Zod on every input, typed errors, no silent catches. It names Google as the default AI provider.
- `voice.md`: the coroner voice, a next step in every error, and ghost lines of at most 15 words.
- `external-apis.md`: one rule list for every call to GitHub, deps.dev, npm and the AI providers. Fixed hosts, an injectable fetch, a 10 second timeout, Zod on every body, a typed error class per client, safe logs, and a cache that never keeps a partial answer. It has `inclusion: fileMatch` on `src/server/**`, so it loads only when I work on network code. The registry clients and the two review agents were written against it.

## Hooks

All four run when a file is saved and speak only when something is wrong. The fourth, `lint-on-save`, runs ESLint on the saved file and reports only errors.

- `voice-check` flagged the saved-example notice in `ReportNotices.tsx` for having no next step. It read "Saved example report from [date]. The live autopsy failed, so this copy came out of the archive." Git shows the fix: "Try again in a few minutes for a fresh one." was added in the next commit. Later it flagged a notice of four sentences, which I cut to two.
- `test-on-save` caught a line-break bug. "It is not\nstill maintained." was missed, because READMEs wrap sentences across lines. A sentence now ends at ".", "!", "?" or a blank line.
- `secret-guard` found only fake test strings, and nothing real. A scan of all 44 commits agrees: the only matches are the hook's own pattern and fake keys in tests, such as `sk-ant-should-not-appear`.

## MCP

I set up the GitHub MCP server, but I barely used it. `mcp.json` reads its token from `${GITHUB_TOKEN}`, so no secret is in the file. The app itself doesn't use MCP. It calls GitHub's REST API from server code.

## Property-based testing

The properties live in the specs. Examples:

- The score is 0 to 100 and equals the sum of its parts.
- Dead needs "archived, or quiet with two decay signals."
- An invented death date becomes "unknown."
- The daily cap is never exceeded.
- Every AI error maps to one reason and never leaks a key.

For the bug fix, fast-check found a shrunk counterexample before the fix.
In the Kiroween week I kept a rule: run the mutation check against a clean baseline first. One early run looked as if it caught a bug, but a test was already failing. Totals this week: 34 deliberate bugs for the recovery plan, 17 for the ecosystem record, 10 for the timeline and 13 for the simulator. One more change to the simulator survived because the surrounding code made it a no-op, so I deleted that dead code instead of writing a test for it.
Two bugs in my own tests came from fast-check. A property that returned vitest's `expect(...)` was treated as async, so it "failed" on a pure function. The fix is a block body that returns nothing. And a coverage guard now fails a test if a generator stops producing the cases it exists for.

I also broke the code on purpose, then restored the files byte for byte. That was 20 bugs across 4 specs (6, 5, 5 and 4). 19 were caught on the first try. One was not. In `signal-depth`, "use the oldest date instead of the freshest" passed all 9 tests, because the property rarely produced an old date to fill a gap. I added a second property that always adds one and raised the first to 500 cases. Then 2 tests failed, as they should.

## The Kiroween week
Six features. The first five went spec first, then pure logic with property tests, then the network code, then the UI. The sixth was the layout itself.
- **`community-fixes`:** open pull requests and forks that change real code.
- **`recovery-architect`:** an AI plan where every action cites an evidence ID that code wrote. Code drops any action that cites an ID that does not exist.
- **`ecosystem-record`:** deps.dev and npm facts about the packages a repository publishes.
- **`death-timeline`:** dated facts and labelled trends from data already on the page.
- **`resurrection-simulator`:** the score rules applied to a copy of the inputs with some fixes ticked, in the browser, labelled hypothetical.
- **`report-layout`:** the report was one 9,000px column, so the best parts went unseen. I did not start from code. I drew ten HTML mockups first (plans A to H, with variants), looked at each as a screenshot, and chose `plan-f4.html` for both color modes. The app then followed it in stages. Every test that counted all the items in a card or looked for a fold was changed with a "Was / now" note, and a small helper, `openCard()`, opens a card the way a reader does. The spec says what each requirement was before and what it is now. I ran no deliberate-bug checks on this feature, because it holds no rule: the tests cover what opens, what is held back, and that nothing is removed from the page.

Each spec was edited after the code to record where the result differs from the design. The `ecosystem-record` design ends with a list of 12 such differences. The honesty rule shaped every one of them. A request that fails is "unavailable", a 404 is "not found", and neither is ever shown as zero.

## Custom agents
Two read-only agents in [`.kiro/agents`](../.kiro/agents), made with Kiro's custom agent creator.
- `security-reviewer` reads a diff against a checklist and answers PASS, PASS WITH NOTES or FAIL with file and line.
- `test-reviewer` maps each acceptance criterion and property of a spec to a test, marks it COVERED, WEAK or MISSING, and proposes deliberate bugs.

What they found:
- The first review of the recovery plan was a **FAIL** with one high finding: text written by the AI could end up inside an evidence ID. The fix: IDs are built by code from a verified GitHub address, never from AI text. A second review passed with notes.
- The review of the ecosystem record passed with notes. Five were fixed. The response size was checked after the whole body was read, and counted characters, not bytes. A version or advisory ID of `..` would have been resolved away by a URL path. An advisory with an unusable ID was dropped from the count. An empty package list read "deps.dev did not answer" when it had answered. A comment claimed the AI prompt held no registry text, but it holds the package name. Two notes were left open on purpose, because they affect every route: the rate limit keys on a header a caller can set, and there is no overall deadline for one record.
- The `test-reviewer` listed 16 mutations that the tests would miss. It was right: for example, nothing tested a 429 or a network error at the service level, or that the 30 minute cache time was wired in. I added about 40 tests, then ran the mutations. All 17 were caught.

## Not used
Kiro powers. All four hooks use the agent action, with no command hooks.

## Last-day additions, and a mistake the tests caught

On 2026-12-02 I added nine specs in one evening (`reliability-retry`, `alternatives-comparison`, `community-maintained`, `timeline-history`, `simulator-scenarios`, `recovery-plan-sections`, `dependency-checkup`, `report-export`, `lint-setup`). Four of the features were written in parallel by Kiro sub-agents, each given the steering files, one finished spec as a model, and a brief that said which shared files to touch with small edits only. The agents were stopped before they ran their own checks, so I finished them. The full suite then had 15 failures. Thirteen were older tests that still expected the old plan format, the old section layout and one fewer request, and I updated them. One was a real defect (an encoding mix-up that turned an ellipsis into three garbled characters). One was my own mistake, described below. The check-up also had its API and components but no page, so I wrote the page, the home-page link and 9 screen tests.

The honest mistake: my deliberate-bug script restores a file after each run. One run was interrupted, the restore never happened, and I committed the file with the bug still in it (a timeout was being retried). A test I had written for exactly that rule failed on the next full run and pointed at the line. A second interrupted run left a harmless line-ending change. Since then the script reads its changes from a file and I check `git status` after every batch. One bug check also showed a real test gap (the NDJSON line cap), so I added the test first and then confirmed the check was caught.

## The Rebirth page, built on 2026-12-03
I wrote the spec `rebirth-prompt` (requirements, design, tasks) before the code, and the honesty rules in it became tests: the map has no field that can hold a finding, a score value or a progress state, and a test fails if one appears.

I drew the workflow map as a standalone HTML file first (`docs/mockups/rebirth-journey.html`) and checked screenshots in light mode, dark mode and at a phone width, then checked the real page the same way. Screenshots found layout bugs at both stages: in the mockup, labels that overflowed their boxes and a CSS class name I had reused that collapsed boxes to one pixel; in the real page, an eighth stage clipped on the narrower column and a who-does-what strip cut off.

Three checks caught real mistakes:
- The palette test that already existed in the repository failed on my first blue for the external AI (4.29 to 1 against a 4.5 minimum). I darkened it, and the same test now lists the four new colour tokens.
- I first assumed the README text was not available to the Rebirth prompt. Reading a saved report showed it was, along with the issue titles, commits per year and backlog numbers. The prompt now uses them, and the workflow map shows this repository's real values in stages 1 to 3.
- A property test that tries hostile text (backticks, tildes, direction marks, control characters) in the description, README excerpt, issue titles and package names proved that none of them can close the fenced block that holds it.

What it does not do, and says so on the page: the Rebirth page reads no source code and no folder tree. The report's Code study reads 12, 30 or 50 files depending on the mode the reader picks, and the Rebirth prompt tells an external AI agent to read more.
