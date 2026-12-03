# Séance: Product

Séance is a web app. A developer pastes a public GitHub repo URL and gets an "Autopsy Report": whether the project is dead, finished or alive, whether it is worth reviving, and a recovery plan.

## The five questions every report answers
1. What happened to this software?
2. Why did it become inactive?
3. Is a community already reviving it?
4. Can it realistically be brought back?
5. What should a developer do next?

## The report contains
- Cause of death
- What the project was meant to do
- Revival Score (0-100)
- Next steps
- Community fixes waiting: open pull requests and forks with real code changes
- Recovery plan: an on-demand, AI-written plan that cites only evidence Séance collected
- Rebirth prompt and workflow map (`/rebirth`): a downloadable Markdown prompt for an external AI coding agent, built by code from verified facts only, and a map of the planned workflow. Séance does not run the investigation and never shows a finding, a score value or a progress state for it
- Code study (built, three modes): a folder map, an architecture overview read from folder names, stack, entry points, key symbols, license and dependencies, from up to 12 files of the default branch, or 30 (Deep) or 50 (Extensive) when the reader asks, including the packages of an npm monorepo, inside a byte budget and a time limit. Every entry point and selected file that was not read is listed with the reason. It reads no code beyond those files, runs nothing, and says how much it read.
- Ecosystem record, death timeline and resurrection simulator (built). Alternatives comparison, community-maintained forks, release history, a 10-section recovery plan and a full-report export are also built (see IMPLEMENTATION_ROADMAP.md)

## Audience
Developers deciding whether to depend on, fork, or revive an old project.

## Scope rules
- No login, no database.
- Pages: one input page, one report page. A third page, `/checkup` for dependency lists, is built. A fourth page, `/rebirth`, is built (2026-12-03): it turns one repository's verified facts into a Markdown prompt for an external AI agent and shows a map of the planned workflow. It adds no route, no account, no storage and no AI call: it reads the existing `POST /api/vitals` and `POST /api/report/dependencies`. No others.
- Reject any feature that adds accounts, payments, or background jobs.
- Never store user input (URLs or pasted manifests) beyond the in-memory caches that already exist. The one exception is the check-up's lookup caches (deps.dev, OSV and npm answers keyed by package name and version, bounded and in memory, one to six hours). They hold public package names and versions only, never the pasted file, and private or local packages are never looked up.

## Honesty rule
The app must never invent facts. If data is missing, show "unknown" instead of guessing. This applies to AI-generated text as well as GitHub data.
- Missing data is never proof of safety: "no advisories found" and "advisories unknown" are different statements.
- AI text may only cite evidence Séance collected. Code removes any reference it cannot match, and builds every link itself.
- Hypothetical results (for example a simulator) are labelled hypothetical and never change the real score.
