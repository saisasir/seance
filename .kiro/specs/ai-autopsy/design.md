# Design: Séance AI autopsy

## Flow

```
POST /api/autopsy
  -> shared rate limiter by IP                 (same instance as /api/vitals)
  -> validate body { url }                     (src/server/routeHandler.ts)
  -> parse URL, autopsy cache lookup           (src/server/autopsyService.ts)
  -> vitals service (uses the vitals cache)    (src/server/vitalsService.ts)
  -> build prompt                              (src/lib/autopsyPrompt.ts, pure)
  -> call Claude, parse, validate, retry once  (src/server/anthropic.ts, src/lib/autopsy.ts)
  -> cache { vitals, autopsy }, respond
```

## Modules

| File | Responsibility |
| --- | --- |
| `src/lib/autopsy.ts` | `autopsySchema`, `stripCodeFences`, `parseAutopsyText(text): Result<Autopsy, string>`. |
| `src/lib/autopsyPrompt.ts` | `SYSTEM_PROMPT`, `autopsyInputFrom(vitals)`, `buildAutopsyPrompt(input)`, `buildRetryMessage(errors)`, `escapeUntrusted`, `unescapeUntrusted`. |
| `src/lib/resurrect.ts` | `generateResurrectMd({ vitals, autopsy, repoUrl })`. |
| `src/server/anthropic.ts` | `createAnthropicClient({ fetch, apiKey, model })`, `modelOptions(model)`, `AnthropicError`. |
| `src/server/autopsyService.ts` | `createAutopsyGenerator` (prompt, call, retry) and `createAutopsyService` (cache, vitals, generator). |
| `src/server/routeHandler.ts` | Generic `createUrlRouteHandler`: rate limit, body validation, error responses. Both routes use it. |
| `src/app/api/autopsy/route.ts` | Thin `POST` wrapper. |

## Core engine changes

- `gitHubRepoSchema` gains `description: string | null`. `gitHubIssuesSchema` gains `title: string`.
- VitalSigns gains `metadata.description` and `recentIssueTitles` (the first 15 sampled issues, at most 15 titles).
- `vitalsHandler.ts` now wraps the generic route handler. Its behavior doesn't change.

## Prompt

The system prompt is a constant that holds all rules. The user message holds only data, in this order:

```
<vital_signs>{VitalSigns JSON without readme, metadata.description, recentIssueTitles}</vital_signs>
<untrusted_description>…</untrusted_description>
<untrusted_readme>…</untrusted_readme>
<untrusted_issue_titles>- title per line</untrusted_issue_titles>
README status line, issue count line, closing reminder
```

- **Escaping:** untrusted text has `&` replaced by `&amp;`, `<` by `&lt;`, and `>` by `&gt;`. After escaping, the text contains no `<`, so it cannot open or close any tag. The system prompt tells the model what the entities mean.
- **VitalSigns JSON:** `<`, `>`, and `&` are written as `\u003c`, `\u003e`, and `\u0026`, which is still valid JSON.
- **Excluded fields:** `activeForks` (fork names chosen by strangers, only needed by the report page) is dropped along with the README, description, and issue titles.
- **Limits:** README at most 6000 characters, description at most 1000, at most 15 titles of at most 300 characters each, with whitespace collapsed in titles so each title stays on one line. Truncation happens before escaping, so the limits count original characters. A cut that would split a UTF-16 surrogate pair drops the dangling half.
- **Retry message:** a user turn with the errors inside `<validation_errors>` (escaped, at most 1500 characters). It follows the failed reply, which is sent back as an assistant turn. The messages always end with a user turn, because current models reject prefill.

## Anthropic request

`POST https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version: 2023-06-01`, and `content-type: application/json`. The body is `{ model, max_tokens: 1200, system, messages, ...modelOptions(model) }`, and the request has a 30-second `AbortSignal.timeout`.

`modelOptions(model)`:

| Model | Options | Why |
| --- | --- | --- |
| Matches `claude-3*`, `claude-{haiku,sonnet}-4[-0..6]`, `claude-opus-4[-0..6]` (with or without a date suffix) | `{ temperature: 0.3 }` | These accept sampling parameters. |
| `claude-haiku-5*` | `{ thinking: { type: "disabled" } }` | Haiku 5.5 rejects `temperature` (400) and thinks by default, and thinking counts toward `max_tokens`. |
| Anything else | `{}` | Newer models reject `temperature`. Unknown models get the safe default. |

The response is validated with Zod: `content` is an array of `{ type, text? }`, and `stop_reason` is a string or null. Text blocks are joined, and other blocks are ignored.

## Retry and errors

```
attempt 1: call -> parse
  ok -> done
  invalid -> attempt 2 with [user prompt, assistant reply, user retry message]
attempt 2: call -> parse
  ok -> done
  invalid -> AI_FAILED
```

Transport failures (`missing_key`, `network`, `timeout`, `http`, `bad_response`) and `refusal` stop at once with `AI_FAILED`. `daily_limit` (the request was never sent, because `withDailyCap` refused it) stops with `DAILY_LIMIT`. A `stop_reason` of `max_tokens` counts as invalid output, because the JSON is cut off.

`AI_FAILED`: status 502, message "The coroner's notes came back unreadable. Try again in a minute."

## Cache and rate limit

- Autopsy cache: `TtlCache<{ vitals, autopsy }>`, 10 minutes, 500 entries, key `owner/repo` in lowercase. Only successes are stored.
- The vitals service keeps its own cache, so a recent `/api/vitals` call saves the GitHub requests.
- Both routes share one `SlidingWindowRateLimiter`. That keeps the AI route from doubling a client's budget.

## Correctness properties

- **P1:** For any object that passes `autopsySchema`, `JSON.parse(JSON.stringify(a))` deep-equals `a`, and it passes the schema again with the same result.
- **P2:** For any `{ vitals, autopsy, repoUrl }`, including steps with newlines and `- [ ]` text, the output has exactly one line starting with `- [ ] ` per step.
- **P3:** For any README length, the unescaped content of `<untrusted_readme>` has at most 6000 characters and is a prefix of the input.
- **P4:** For any README, description, and titles, including ones that contain the delimiter tags, each delimiter tag appears exactly once, the opening tag comes before the closing tag, no section content contains `<`, and the unescaped content matches the input after truncation.

## Testing

- Pure tests: schema bounds, fence stripping, parse errors, prompt contents, RESURRECT.md output, and properties P1-P4.
- AI tests with a fake `fetch` (no network): valid JSON, JSON in code fences, invalid then valid, invalid twice, a README with "ignore previous instructions", HTTP, network, and timeout errors, refusal, a missing key, thinking blocks, and request body checks (model options and no secrets in the body).
- Route tests: success, cache hit, vitals error passthrough, `AI_FAILED`, and the shared rate limit.

## Changes from status-and-hardening

- **Prompt:** the trusted JSON gains `status`, `statusReasons`, `readmeSignal`, `backlog`, `isFork`, and `samples.botCommits`. `forkOf`, `movedTo`, and `activeForks` stay out, because other people choose those names. The status reasons never contain README text. The data notes add the status and the allowed dates for `timeOfDeath.date`.
- **System prompt:** a Status section (explain why the repository is quiet, never contradict the status, and for complete projects say nothing is broken). `whatBrokeIt` is 1-5 items, and `modernAlternatives` items ask for `repo`.
- **After validation** (`src/server/autopsyService.ts`): `checkTimeOfDeath`, then `applyStatusRules`, then `AlternativesVerifier`, then `reportSchema`. The response's `autopsy` is a `ReportAutopsy`, where alternatives are `{ name, oneLiner, verified, url }` and evidence allows 12 items.
- **Daily cap:** `withDailyCap` wraps the Anthropic client, so every request, retries included, uses one call from `DAILY_AI_LIMIT`.
- **Saved examples:** when a live request for an example repository fails, the service serves its saved report.