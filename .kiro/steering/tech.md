# Séance: Tech

## Stack
Next.js (App Router), TypeScript (strict mode), Tailwind CSS, Zod, Vitest, fast-check.

## Server-only calls and secrets
- All GitHub and AI provider calls happen on the server only.
- The AI provider is chosen with `AI_PROVIDER`: `google` (Gemini, the default) or `anthropic`.
- Secrets and settings come from env vars:
  - `GOOGLE_API_KEY`, `GOOGLE_MODEL` (default `gemini-3.1-flash-lite`)
  - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-haiku-5-5`), only when `AI_PROVIDER=anthropic`
  - `GITHUB_TOKEN`
  - `DAILY_AI_LIMIT` (default 200 AI calls per UTC day on each server instance)
- Never log or return secrets.

## Architecture
- `src/lib`: pure logic (parsing, scoring, formatting). No network calls, so it is easy to test.
- `src/server`: network code (GitHub and the AI providers).
- `src/components`: UI code.

## Validation
Validate every external input with Zod: the URL, GitHub responses, and AI responses.

## Error handling
- Every function that can fail returns a typed result or throws a typed error.
- No silent catches.

## Testing
Use Vitest for unit tests. Use fast-check for property tests on pure logic in `src/lib`.
