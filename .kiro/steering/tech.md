# Séance: Tech

## Stack
Next.js (App Router), TypeScript (strict mode), Tailwind CSS, Zod, Vitest, fast-check.

## Server-only calls and secrets
- All GitHub and Anthropic calls happen on the server only.
- Secrets come from env vars:
  - `ANTHROPIC_API_KEY`
  - `ANTHROPIC_MODEL` (default `claude-haiku-5-5`)
  - `GITHUB_TOKEN`
- Never log or return secrets.

## Architecture
- `src/lib`: pure logic (parsing, scoring, formatting). No network calls, so it is easy to test.
- `src/server`: network code (GitHub, Anthropic).
- `src/components`: UI code.

## Validation
Validate every external input with Zod: the URL, GitHub responses, and AI responses.

## Error handling
- Every function that can fail returns a typed result or throws a typed error.
- No silent catches.

## Testing
Use Vitest for unit tests. Use fast-check for property tests on pure logic in `src/lib`.
