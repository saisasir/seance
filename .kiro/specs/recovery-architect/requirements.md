> Extended by `.kiro/specs/recovery-plan-sections` (ten sections, `schemaVersion: 2`). Where the two differ, the newer spec wins.

# Requirements: Recovery architect

## Introduction

The report says whether a project is dead, finished or alive, and lists 3 to 6 resurrection steps written by the AI. Those steps are not tied to evidence, so a reader cannot tell which fact supports which step.

This feature answers product question 5, "What should a developer do next?", with a recovery plan in which every action cites evidence Séance collected. The AI writes the plan. Code decides which evidence exists, removes anything it cannot match, sets the order, and builds every link.

Principle: the AI explains and plans. It never supplies facts, links or evidence. If evidence is missing, the plan says so.

This feature extends `.kiro/specs/ai-autopsy` and `.kiro/specs/community-fixes`. It adds no accounts, no database and no background jobs. It does not change `/api/autopsy`, the status rules or the Revival Score. Every test mocks GitHub and the AI provider.

## Glossary

- **Evidence catalogue**: the list of facts about one repository, built by code, each with a stable ID. The AI may cite only these IDs.
- **Evidence ID**: a stable name such as `STATUS`, `CI`, `PR-12`, `FORK-carol/widget` or `ALT-vitest`.
- **Action**: one recommended step, with a title, an area, a priority, a reason, up to 4 steps, and the evidence IDs it rests on.
- **Blocking evidence**: evidence that justifies a critical priority: the repository is archived, CI is failing, or the README says the project is deprecated or moved.

## Resolved conflicts

1. **Twelve plan sections.** The product brief lists twelve sections (summary, condition, root causes, risks, migration, security, community fixes, architecture, testing, deployment, maintenance, roadmap). Twelve free-text sections would give the AI twelve places to invent facts. The plan has a summary, a list of actions, a list of risks and a list of unknowns. Each action has an `area` (dependencies, security, community, testing, deployment, maintenance, architecture), which covers the brief's sections. Sections without evidence are simply absent, not filled with guesses.
2. **Dependencies and advisories.** Package and advisory evidence arrives with the Ecosystem Record (a later milestone). The catalogue is a list that code can extend, so those IDs can be added without changing the plan format. Until then the plan says dependency and security facts are unknown.
3. **Facts inside prose.** Code verifies evidence IDs, `#123` and `PR-123` references, dates and links. It does not verify every name or version mentioned in a sentence. The UI says the evidence IDs are verified and the wording is the AI's opinion.
4. **Cost.** A plan costs 1 AI call, or 2 with the existing retry. It runs only when the user asks, and it counts against `DAILY_AI_LIMIT`. Simultaneous requests for one repository share a single call.
5. **Where the exports live (changed from the first draft).** The first draft put the plan inside `RESURRECT.md`. That file is built when the user presses its button, from the report alone, and the plan loads later and on demand. Mixing them would need the page to hold the plan in shared state for one extra file. Instead the plan section offers its own `RECOVERY_PLAN.md` and a JSON file. `RESURRECT.md` is unchanged.
6. **Changes after the security review.** The first review (FAIL) found that an evidence ID could contain a name written by the AI, that link, date and pull request checks missed many written forms, that a plan written without community data read as "nothing is waiting", and that a rotating `x-forwarded-for` header could dodge a per-IP limit. Requirements 1.5-1.8, 3.4-3.6 and 5.3-5.5 below are the result. One gap is left open on purpose: the limiter keys on the first `x-forwarded-for` entry for every route, so a per-IP limit is only as good as the host's proxy. The shared ceiling in 5.3 caps the damage.
7. **Dependencies and advisories.** Séance does not check them yet (they arrive with the Ecosystem Record). The catalogue always carries a `DEPENDENCIES` entry saying so, instead of leaving the topic out.

## Requirement 1: The evidence catalogue

1. CODE SHALL build the catalogue from the vital signs, the community report and the verified alternatives. THE AI SHALL NOT add to it.
2. EACH entry SHALL have an `id`, a `kind`, a `label`, a `value` (a plain sentence written by code from the data) and a `url` (built by code, or null).
3. THE catalogue SHALL include, when the data exists: `STATUS`, `SCORE`, `ACTIVITY`, `COMMITS`, `ISSUES`, `BACKLOG`, `CI`, `LICENSE`, `ARCHIVED`, `README`, `PR-{number}` and `FORK-{owner/repo}` for each community finding, and `ALT-{name}` for each verified alternative.
4. A fact that is unknown SHALL appear with the value "unknown". It SHALL NOT be left out or guessed.
5. IDs SHALL be unique. URLs SHALL be `https://github.com/...` addresses built from validated names and numbers.
6. TEXT from GitHub (pull request titles, fork names) SHALL be capped at 120 characters in `value`.
7. EVERY ID SHALL match `^[A-Za-z0-9._/-]+$`. An alternative's ID SHALL be built from its verified GitHub address (`ALT-owner/repo`), never from the name the AI gave it, and its text SHALL name that address.
8. THE catalogue SHALL say so when it cannot know something, with one entry each: `COMMUNITY` (unknown when the section failed, "none found" only when every part answered), `ALTERNATIVES` (unknown when the autopsy report was not available, "none verified" when there are none) and `DEPENDENCIES` (always unknown for now).
9. THE dates the AI may mention SHALL come only from GitHub date fields (commits, releases, merges, pull request updates), never from the text of a pull request title.

## Requirement 2: The plan format

1. THE AI SHALL return JSON with `summary` (at most 500 characters), `actions` (3 to 8), `risks` (0 to 5) and `unknowns` (0 to 5).
2. EACH action SHALL have `title` (at most 100), `area`, `priority` (critical, high, medium or low), `why` (at most 300), `steps` (1 to 4, each at most 200) and `evidence` (1 to 4 IDs).
3. EACH risk SHALL have `risk` (at most 200) and `evidence` (1 to 3 IDs).
4. THE reply SHALL be validated with Zod. An invalid reply gets one retry with the problem described, as the autopsy generator does.

## Requirement 3: Checks that run on the reply

1. EVERY cited ID that is not in the catalogue SHALL be removed. AN action left with no valid evidence SHALL be dropped, and so SHALL a risk.
2. AN action or risk whose text mentions `#123` or `PR-123` for a number that is not in the catalogue SHALL be dropped.
3. ANY date in the form `YYYY-MM-DD` in a text field SHALL be one of the dates in the catalogue, or it is replaced by "unknown".
4. ANYTHING a reader or a Markdown renderer could follow as a link SHALL be replaced by "[link removed]": web addresses (`http://`, `https://`, `ftp://`, `www.`), other URL schemes (`javascript:`, `data:`, `mailto:`, `file:`), protocol-relative addresses (`//host`) and bare host names with a common top-level domain (`evil.com/x`). Links come only from the catalogue. The rules live in `src/lib/textSafety.ts`, shared with the Markdown export.
5. A date in any written form other than an allowed `YYYY-MM-DD` SHALL be replaced by "unknown": "March 3, 2021", "3 March 2021", "March 2021", "2021/03/05", "03/05/2021", "2021.03.05".
6. A reference to a pull request in any written form SHALL count: `#12`, `PR-12`, `pr-12`, `PR 12`, `PR12`, `PRs 12`, `pull request 12`, `pull request #12`, `pull/12`. Case does not matter.
5. A `critical` priority SHALL be kept only when the action cites blocking evidence. Otherwise it is lowered to `high`.
6. Actions SHALL be ordered critical, high, medium, low, and in the AI's order within a priority.
7. IF fewer than 1 action remains after the checks THEN the plan SHALL fail with AI_FAILED and reason BAD_ANSWER, and no plan is shown.
8. THE number of actions removed SHALL be reported to the UI, so the reader knows some AI output was discarded.

## Requirement 4: The prompt

1. THE prompt SHALL list the catalogue, and tell the AI to cite only those IDs, to say "unknown" when evidence is missing, and to put anything it cannot support in `unknowns`.
2. THE prompt SHALL mark GitHub text (titles, names) as data, not instructions, and the system message SHALL say so.
3. THE prompt SHALL NOT contain secrets, the README text, or anything not in the catalogue.

## Requirement 5: Delivery

1. THE plan SHALL load from `POST /api/report/plan` with body `{ url }`, only after the user presses "Draft recovery plan".
2. THE route SHALL check the daily AI cap before any GitHub call and answer DAILY_LIMIT when it is used up.
3. THE route SHALL have its own limit of 5 requests a minute per IP, and a shared ceiling of 12 a minute across all callers, checked after the per-IP limit so a refused caller uses no shared slot. The shared ceiling exists because a client can rotate its `x-forwarded-for` header to dodge a per-IP limit.
4. A plan SHALL be cached for 10 minutes per repository, only when it was built from complete evidence (the community section answered in full). A failed plan, or one built while the community section failed or was partial, SHALL NOT be cached.
5. SIMULTANEOUS requests for the same repository SHALL share one request, so they cost one AI call, not one each. A failed shared request SHALL NOT block a later one.
5. THE section SHALL show: the summary, actions grouped by priority with the area, reason, steps and evidence, the risks, the unknowns, and which evidence each citation points to.
6. EACH cited evidence ID SHALL be shown with its label and value from the catalogue, and linked when it has a URL.
7. THE section SHALL say that evidence IDs were checked by code and that the wording is the AI's opinion.
8. WHEN the AI is unavailable THEN the section SHALL show the reason and a next step, using the existing AI failure copy.

## Requirement 6: Exports

1. THE plan section SHALL offer `RECOVERY_PLAN.md` (a Markdown checklist) and a JSON file, built from the checked plan and its catalogue. See resolved conflict 5: `RESURRECT.md` is unchanged.
2. EVERY piece of text from GitHub or the AI SHALL be escaped in the Markdown: whitespace collapsed, tags and entities neutralised, Markdown characters escaped, links removed (same rules as Requirement 3.4), and `@` unable to start a mention. Links in the file SHALL point only to github.com repositories and pull requests, from the catalogue.
3. THE JSON export SHALL be validated against the report schema before it is written, so a malformed report is never exported.
