# Design: Recovery plan sections

## Flow

Unchanged from `.kiro/specs/recovery-architect`: `POST /api/report/plan` -> `recoveryPlanService.getPlan` -> `buildCatalogue` -> one AI call (2 with the retry) -> `parsePlanText` -> `checkPlan` -> `planReportSchema` -> cache.

## Changes

| File | Change |
| --- | --- |
| `src/lib/planDecision.ts` | New, pure: `VERDICTS`, `allowedVerdicts(status, kind)`. |
| `src/lib/evidence.ts` | `RECOMMENDATION` entry. `Catalogue` gains `recommendation` and `allowedVerdicts`. |
| `src/lib/recoveryPlan.ts` | Item and section schemas, `checkItems`, `checkDecision`, `schemaVersion: 2`, strict report schema, `capped`. |
| `src/lib/recoveryPrompt.ts` | Section rules and the allowed verdicts line. Delimiters and the data rule are unchanged. |
| `src/lib/planExport.ts` | Ten sections in Markdown, same `mdText`. |
| `src/server/recoveryPlanService.ts` | `PLAN_MAX_TOKENS` 4000 -> 10,000, `PLAN_TIMEOUT_MS` 60 s, `capped` in the report. |
| `src/server/anthropic.ts`, `gemini.ts` | Optional `timeoutMs` per request. |
| `src/components/RecoveryPlan.tsx`, `src/lib/copy.ts` | Ten sections, collapsible after the first three. |

## Schema

```
plan: {
  summary, actions, risks, unknowns,                 // as before
  rootCauses: Item[], migration: Item[], testing: Item[], deployment: Item[],     // max 4
  currentState: (Item & { state: "works" | "broken" })[],                         // max 4
  roadmap: { firstWeek: Item[], firstMonth: Item[], later: Item[] },              // max 3 each
  decision: { verdict: Verdict | null, reasons: Item[],                           // max 3
              recommendation: { kind, title, detail } | null, conflict: boolean }
}
Item = { text: string (<= 240), evidence: string[] (1-4) }
report: { schemaVersion: 2, ..., removed, lowered, capped }      // strict
```

The raw schema is looser, so a few extra items or characters do not cost an AI call: sections default to empty, an item has up to 8 IDs and 400 characters, a section up to 6 items. Code filters first and caps after, so the cap never removes a valid item in favour of an invalid one.

## Output size

A plan that is full to the prompt's limits (6 actions with 4 steps, 4 risks, 5 unknowns, 4 items in each of five sections, 3 in each roadmap phase, 3 decision reasons, every field at its maximum length) is about 25,000 characters, about 8,300 tokens at a pessimistic 3 characters a token. `PLAN_MAX_TOKENS` is 10,000 (it was 4,000). A test computes this from the schema constants, so raising a cap without raising the limit fails. A typical plan is about 3,000 tokens. At that length the 30-second client timeout is tight, so the plan call passes 60 seconds.

## Decision

`allowedVerdicts(status, recommendationKind)` is pure and total. `buildCatalogue` stores its result. `checkDecision` keeps the AI verdict only when it is allowed and at least one reason survives the item checks. Otherwise the checked decision has `verdict: null` and `reasons: []`, and `conflict` is true when the verdict was not allowed. The recommendation is always copied from the code.

## Correctness properties

- **P1 (only real evidence, every section):** every ID in a checked plan, in any section, is in the catalogue.
- **P2 (all-invalid section):** a section whose items all cite unknown IDs is empty after the check.
- **P3 (no links, invented dates or pull requests, every section):** the rules of the first spec hold for all new text fields.
- **P4 (bounds):** sections never exceed their caps, and every text is at most 240 characters.
- **P5 (decision):** a kept verdict is always in `allowedVerdicts` of the catalogue. For `adopt-fork` it is `fork`, for status `alive` it is `go`.
- **P6 (allowed set):** `allowedVerdicts` is never empty, and a `continue` recommendation allows only `go`.
- **P7 (export):** the Markdown of any plan holds no raw URL from the inputs, no raw `<` or `>`, and one heading per section.
- **P8 (schema):** a report with a wrong or missing `schemaVersion`, or an unknown field, is rejected.

## Deliberate-bug checks

Recorded in `tasks.md`.
