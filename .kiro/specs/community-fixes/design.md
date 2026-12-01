# Design: Community fixes waiting

## Flow

```
Report page shows the certificate (unchanged /api/autopsy)
  -> CommunityFixes component: POST /api/report/community { url }
     -> parts limiter (40/min/IP) -> Zod body
     -> communityService.getCommunity(url)
        -> community cache (10 min)
        -> vitals.getVitals(url)            (cached: status, default branch, active forks, canonical name)
        -> github.fetchCommunity(ref, { defaultBranch, forks })
             open PRs, sorted by updated (1 call, fail-soft)
             -> pick 5 candidates (not draft, not bot) -> files for each (<= 5 calls, each fail-soft)
             compare upstream branch vs each active fork   (<= 5 calls, each fail-soft)
        -> buildCommunityFixes(vitals, raw)  (pure, src/lib/communityFixes.ts)
        -> communityReportSchema.safeParse -> cache -> JSON
```

## Changes

| File | Change |
| --- | --- |
| `src/lib/schemas.ts` | `gitHubOpenPullsSchema`, `gitHubPullFilesSchema`, `gitHubCompareSchema`. |
| `src/lib/communityFixes.ts` | New, pure: `fileCategory`, `isMeaningful`, `describeChange`, `whyItMatters`, `pickCandidatePulls`, `buildCommunityFixes`, `communityReportSchema`. |
| `src/server/github.ts` | `fetchCommunity(ref, { defaultBranch, forks })`, using the existing `get`, `fail`, `parseJson`, `optional`-style fail-soft. |
| `src/server/communityService.ts` | New: cache, vitals reuse, Result-typed. |
| `src/server/engine.ts` | Wires the service and a second limiter `partsLimiter`. |
| `src/server/instances.ts` | `communityHandler` via the existing `createUrlRouteHandler`. |
| `src/app/api/report/community/route.ts` | New route. A static route per part is simpler than `[part]` and needs no param validation. |
| `src/components/reportParts.ts` | New: `fetchPart(part, url)` with Zod validation, never throws (same pattern as `reportApi.ts`). |
| `src/components/CommunityFixes.tsx` | New section, mounted by `DeathCertificate` only when a part loader is provided, so existing component tests make no requests. |
| `src/lib/copy.ts` | `community` section ID, ghost line, empty and error text. |

## Fork comparison

`GET /repos/{o}/{r}/compare/{o}:{b}...{fo}:{b}?per_page=20` (GitHub docs: "USERNAME:BASE...USERNAME:HEAD" for branches in the same network). `per_page` limits the commits to 20 and keeps the body small. Files are still returned on the first page, up to 300. The schema reads `status`, `ahead_by`, `total_commits`, `commits[]` (sha, author login and type, message, author date) and `files[]` (filename, status, additions, deletions). Patches are stripped by Zod.

- `ahead_by` is GitHub's count; "human commits ahead" counts non-bot commits among those returned, and the UI says when only 20 were read.
- 404 (branch missing) and 422 give "not compared". Other errors give "not checked". Neither invents anything.

## Categories

`fileCategory(path)` checks in this order, so each path gets exactly one category: `dependencies` (exact base names), `ci` (path prefixes and names), `tests` (folder segment or name pattern), `docs` (extensions, folders, base names), `source` (extensions), `other`. Dependencies go first so `docs/package.json` is a dependency file, and tests go before source so `src/foo.test.ts` is a test. All checks are string operations on lowercase paths. No regex runs on untrusted text, except a whole-word keyword check on titles capped at 300 characters, using a fixed, non-nested pattern.

## Why it matters

Fixed rules, combined in this order and capped at 3 reasons:

| Evidence | Reason |
| --- | --- |
| title or commit has `security`, `cve`, `vulnerability`, `xss`, `injection` | "Mentions a security fix in its title or commits." |
| has `fix`, `fixes`, `bug`, `crash`, `leak`, `memory` | "Mentions a bug fix in its title or commits." |
| has `node`, `python`, `typescript`, `types`, `esm`, `compat`, `upgrade`, `migrate` | "Mentions compatibility or upgrade work in its title or commits." |
| touches `dependencies` | "Updates dependencies, which often fixes install or security problems." |
| touches `tests` | "Adds or changes tests." |
| touches `source` and nothing above matched | "Changes the code itself." |

## Correctness properties

- **P1 (total categories):** `fileCategory` returns one of the six categories for every string and never throws.
- **P2 (docs never count):** any list of files that are all `docs`, `ci` or `other` is not meaningful.
- **P3 (bots never listed):** no pull request finding has a bot author, and no fork finding counts a bot commit as a human commit ahead.
- **P4 (drafts never listed):** no pull request finding is a draft.
- **P5 (caps):** at most 5 pull request findings and 5 fork findings, and `pickCandidatePulls` returns at most 5.
- **P6 (links built by code):** every finding URL matches `^https://github\.com/[\w.-]+/[\w.-]+(/pull/\d+)?$` and uses the validated name and number.
- **P7 (recommendation follows rules):** alive status always gives "continue"; otherwise the first matching rule in Requirement 4.3 wins, and the IDs it cites are all findings in the report.
- **P8 (unknown stays unknown):** when a file list or compare failed, the item is in `notChecked` and never in the findings.

## Deliberate-bug checks

Planned, one at a time, after the tests are written:

1. Remove the bot check in `pickCandidatePulls`. P3 must fail.
2. Return `true` from `isMeaningful` for `docs`. P2 must fail.
3. Swap the order of rules 2 and 3 in the recommendation. P7 must fail.
4. Put a failed compare into findings with zero files. P8 must fail.
