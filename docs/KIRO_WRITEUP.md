# How I used Kiro

## Kiro IDE (and what I did not try)

I used Kiro IDE only. I did not try Kiro CLI, Kiro Web or Kiro Crew. Everything Kiro-related is in [`.kiro/`](../.kiro): specs, steering, hooks and an MCP config. The bug-fix spec also holds Kiro's own task records, including property-test results.

## Spec-driven development

I wrote 8 specs. Three were the first build: `core-engine` (GitHub data, score, API), `ai-autopsy` (prompt, safety checks, RESURRECT.md) and `seance-ui`. The other five each came from a real problem:

- `status-and-hardening`: renamed repos, forks and a daily cap.
- `pulls-disabled-404-fix`: repos with pull requests turned off failed with a 502.
- `readme-signal-precision`: zenazn/goji was called dead because its README said "superseded by".
- `deprecated-signal-precision`: a README calling one install method deprecated made a live project look dead.
- `signal-depth`: more signals and a seven-part score.

The order was spec, then tests, then code, but only from `readme-signal-precision` onward. There, 47 of 104 new tests failed before the fix, for the expected reasons. The bug-fix spec wrote a failing test first too. The first two specs wrote code first and tests second.

Spec-first was slower at the start, but it caught bugs early. Later specs edited earlier ones with "was / now" notes, so the specs stayed accurate.

## Steering

- `product.md`: no login, no database, two pages, and never invent facts. Show "unknown" instead.
- `tech.md`: stack, server-only secrets, Zod on every input, typed errors, no silent catches. It names Google as the default AI provider.
- `voice.md`: the coroner voice, a next step in every error, and ghost lines of at most 15 words.

## Hooks

All three run when a file is saved and speak only when something is wrong.

- `voice-check` flagged the saved-example notice in `ReportNotices.tsx` for having no next step. It read "Saved example report from [date]. The live autopsy failed, so this copy came out of the archive." Git shows the fix: "Try again in a few minutes for a fresh one." was added in the next commit. Later it flagged a notice of four sentences, which I cut to two.
- `test-on-save` caught a line-break bug. "It is not\nstill maintained." was missed, because READMEs wrap sentences across lines. A sentence now ends at ".", "!", "?" or a blank line.
- `secret-guard` found only fake test strings, and nothing real. A scan of all 7 commits agrees.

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

I also broke the code on purpose, then restored the files byte for byte. That was 20 bugs across 4 specs (6, 5, 5 and 4). 19 were caught on the first try. One was not. In `signal-depth`, "use the oldest date instead of the freshest" passed all 9 tests, because the property rarely produced an old date to fill a gap. I added a second property that always adds one and raised the first to 500 cases. Then 2 tests failed, as they should.

## Not used

Custom agents and powers. `.kiro/agents` and `.kiro/powers` don't exist. All three hooks use the agent action, with no command hooks.
