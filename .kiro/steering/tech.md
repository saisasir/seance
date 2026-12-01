# Séance: Tech

## Stack
Next.js (App Router), TypeScript (strict mode), Tailwind CSS, Zod, Vitest, fast-check.
Do not add npm dependencies before the hackathon deadline (2026-12-04) without asking.

## Server-only calls and secrets
- All GitHub, registry and AI provider calls happen on the server only.
- The AI provider is chosen with `AI_PROVIDER`: `google` (Gemini, the default) or `anthropic`.
- Secrets and settings come from env vars:
  - `GOOGLE_API_KEY`, `GOOGLE_MODEL` (default `gemini-3.1-flash-lite`)
  - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-haiku-5-5`), only when `AI_PROVIDER=anthropic`
  - `GITHUB_TOKEN`
  - `DAILY_AI_LIMIT` (default 200 AI calls per UTC day on each server instance). Every AI call counts, including recovery plans.
- Never log or return secrets.

## External sources
- GitHub REST API (`api.github.com`), with `GITHUB_TOKEN` when set.
- deps.dev v3 (`api.deps.dev`), OSV (`api.osv.dev`), npm downloads (`api.npmjs.org`). No keys.
- No other hosts. Rules for these calls are in `external-apis.md`.

## Architecture
- `src/lib`: pure logic (parsing, scoring, formatting, classification). No network calls, so it is easy to test.
- `src/server`: network code (GitHub, registries and the AI providers).
- `src/components`: UI code.
- `/api/autopsy` keeps its response shape. New report sections load separately from `POST /api/report/[part]`, so one slow source never holds up the certificate.
- The Revival Score and status rules in `src/lib/score.ts` and `src/lib/status.ts` do not change without a written reason and regression tests.

## Validation
Validate every external input with Zod: the URL, GitHub responses, registry responses, AI responses, and pasted manifests.

## Error handling
- Every function that can fail returns a typed result or throws a typed error.
- No silent catches.
- A failed optional source makes its section "unknown" or "unavailable". It never fails the whole report.

## Testing
Use Vitest for unit tests. Use fast-check for property tests on pure logic in `src/lib`.
Tests never reach the network: inject a fake `FetchFn`.
