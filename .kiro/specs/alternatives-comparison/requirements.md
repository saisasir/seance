# Requirements: Living alternatives comparison
## Introduction
The report lists up to 3 alternatives the AI suggested and GitHub search confirmed. It shows the name and a link, and
compares nothing. This feature adds a comparison built only from GitHub data, so a developer can see how each
alternative looks next to the original project. It answers product question 5, "What should a developer do next?".

Principle: code collects and decides. No AI text. Every value is a GitHub fact or "unknown". The "may suit you" and
"may not suit you" lists come from fixed rules over those facts, and a rule fires only when the data it needs is present.

It adds no new page, account, database or background job. It does not change `/api/autopsy`, the status rules or the
Revival Score. Every test injects a fake `FetchFn`.

## Glossary
- **Verified alternative**: an entry of `modernAlternatives` with `verified: true` and a GitHub URL, already in the
  cached report.
- **Original**: the repository the report is about. Its facts come from the cached report's vital signs.
- **Unavailable**: GitHub did not answer for that alternative. Unknown: GitHub answered but the value is not there.

## Requirement 1: Delivery
1. THE section SHALL load from `POST /api/report/alternatives` with body `{ url }`, after the user asks for it with a
   button. It SHALL use the existing report-section rate limit (20 a minute per IP) and the 32 KB body cap.
2. THE route SHALL read the verified alternatives and the original's vital signs from the report cache. It SHALL NOT
   start an autopsy or an AI call.
3. WHEN the report is not in the cache AND the repository is not one of the three example graves THEN the route SHALL answer 200 with `{ "state": "not-ready" }`. An example grave served from its saved copy (the live autopsy failed, so nothing was cached) SHALL be compared from that saved copy, which needs GitHub only and no AI. Found on 2026-12-03 in a live run: the comparison said "not in memory" on `atom/atom`, and the UI SHALL say
   plainly that the report has to be loaded again first.
4. THE route SHALL compare at most 3 verified alternatives. WHEN more are listed THEN the answer SHALL carry the number
   left out, and the UI SHALL say so.
5. A COMPLETE answer SHALL be cached for 10 minutes, keyed by repository and alternatives. An answer with any unavailable
   or unknown-by-failure part SHALL NOT be cached.

## Requirement 2: GitHub requests
1. FOR each alternative the client SHALL make at most 2 GitHub requests: `GET /repos/{owner}/{repo}` and
   `GET /repos/{owner}/{repo}/releases/latest`. A third request is never made. WHEN the repository request fails THEN the
   release request is skipped.
2. EVERY URL SHALL be built from a fixed base and the owner and name taken from the verified URL, each encoded.
3. EVERY response SHALL be validated with Zod. A failure SHALL give `unavailable` for that alternative (repository) or
   unknown (release), one safe log line, and never fail the report. A 404 on the release request means "no release", which
   is a fact.
4. COMMITS per year are not collected, because they need a third request. The UI SHALL say so.

## Requirement 3: What a row says
1. A ROW SHALL show: last push date and "x months ago", latest release date and tag, licence, archived yes or no, stars,
   forks, open issues, and language. A value GitHub did not give SHALL show "unknown".
2. A ROW SHALL compare with the original: activity (more active, less active, similar or unknown, by last push, with a
   30-day margin for similar) and licence (same, different or unknown).
3. AN alternative GitHub could not be reached for SHALL show "unavailable", with a next step: open the link on GitHub, or
   reload in a few minutes.

## Requirement 4: Why it may suit you, and why it may not
1. BOTH lists SHALL be built by fixed rules in code. Each item has a rule ID and one plain sentence that begins with "GitHub
   shows" or "GitHub lists", so it is clear where it comes from.
2. SUIT rules: pushed within 180 days; more active than the original; release within 365 days; same licence as the
   original; more stars than the original.
3. NOT-SUIT rules: archived; last push over 365 days ago; no release found; licence differs from the original; no licence
   detected; fewer stars than the original; less active than the original.
4. A RULE SHALL fire only when every value it reads is present. Unknown never fires a rule.
5. AN archived alternative SHALL NOT get any activity rule on the suit list (pushed recently, more active, recent
   release).
6. A list MAY be empty. The UI SHALL then say no rule fired, not that the alternative is good or bad.

## Requirement 5: Showing it
1. THE existing verified name and link SHALL stay. The comparison sits in the same section, shown when the card opens.
2. THE UI SHALL show idle (button), loading, error (with retry), not-ready, and the comparison.
3. THE UI SHALL say the comparison uses GitHub data only, the AI did not write it, and no more than 2 requests are made
   per alternative. Text is plain. No joke names or describes any maintainer or owner.
