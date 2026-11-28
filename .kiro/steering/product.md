# Séance: Product

Séance is a web app. A developer pastes a public GitHub repo URL and gets an "Autopsy Report" for an abandoned project.

## The report contains
- Cause of death
- What the project was meant to do
- Revival Score (0-100)
- Next steps

## Audience
Developers deciding whether to depend on, fork, or revive an old project.

## Scope rules
- No login, no database.
- Two pages only: one input page, one report page.
- Reject any feature that adds accounts, payments, or background jobs.

## Honesty rule
The app must never invent facts. If data is missing, show "unknown" instead of guessing. This applies to AI-generated text as well as GitHub data.
