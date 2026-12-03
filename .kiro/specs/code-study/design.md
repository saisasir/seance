# Code study: design

## Layout

- `src/lib/codeStudyPaths.ts`: pure. Modes and their limits, safe paths, tree files, exclusions, languages, folder map, architecture layers, workspace discovery (glob matcher, pnpm patterns), `package.json` reading, entry points, and file choice.
- `src/lib/codeStudyText.ts`: pure. Redaction, quoting, binary check, line count, symbols, license identifier.
- `src/lib/codeStudy.ts`: pure. The report schema (Zod), the deep request schema, `planStudy` (decides what to read) and `finishStudy` (builds the report from what was read).
- `src/lib/codeStudyMarkdown.ts`: pure. The `CODE_STUDY.md` text. Every repository value is escaped, and every link is built from verified fields.
- `src/server/github.ts`: `fetchTree` (one recursive tree call, refused above 4 MB) and `fetchRepoFile` (one file, capped at 40 KB by reading the stream).
- `src/server/codeStudyService.ts`: the flow, the byte budget, the time limit and the file cache. Only complete studies are cached (10 minutes).
- `src/server/routeHandler.ts`: now takes an optional body schema and passes the parsed body to `run`.
- `src/app/api/report/code/route.ts` (Standard) and `.../code/deep/route.ts` (Deep and Extensive, with its own limiter).
- `src/components/CodeStudy.tsx`: the card and the buttons. It uses the shared `usePart` hook for Standard and `parts.codeMore` for the deeper modes.

## Flow

1. `fetchTree` returns the file list. Unavailable or too large means the study is unavailable and nothing else is requested.
2. The root `package.json` is read first, then `pnpm-workspace.yaml` if it is in the list.
3. `discoverWorkspaces` matches the package globs against the file list. The manifests of the matching packages are read, up to the mode's limit.
4. `planStudy` chooses the files and the entry points that will not be read, with reasons.
5. The chosen files are read, at most 6 at a time. Before each read starts, the service checks the time limit and reserves 40 KB against the byte budget. The reservation is replaced by the real size when the read ends, so the budget is never passed.
6. `finishStudy` builds the report. Symbols and the license identifier come only from files that were read.

## Limits

| Mode | Files | Byte budget | Time limit | GitHub calls at most |
| --- | --- | --- | --- | --- |
| Standard | 12 | 480 KB | 25 s | 13 |
| Deep | 30 | 900 KB | 45 s | 31 |
| Extensive | 50 | 1.5 MB | 70 s | 51 |

- No new read starts after the time limit. A read already started can run up to its own 10-second timeout, so the worst case is about the limit plus 10 seconds. These are ceilings from timeouts, not measurements.
- The host's own function time limit has not been checked. The routes set no `maxDuration`.

## Why these choices

- **Deep and Extensive are a separate route.** A rate limit runs before the body is read, so a stricter limit for the heavy modes needs its own path.
- **Entry points before size.** A large file never displaces a declared entry point. When there are more entry points than the mode can read, the rest are listed as not read.
- **One package after another.** Confirmed entry points are taken in turn from each package, so one package cannot use the whole budget.
- **No source-map reading.** Build output is rarely committed, and each mapping would cost two reads. Generated output is excluded and listed as not read.

## Risks and how they are handled

- A secret in a file: redacted before it is shown. The download uses the same redacted text.
- Prompt-injection text in a file: no AI reads it in this version. It is shown as plain, escaped text and never changes which files are chosen.
- A wrong entry point: entry points are labelled confirmed, inferred or uncertain, and the reason is shown.
- A path that escapes the repository: refused before a request is made, including a path declared in a manifest.
- A very large repository: the file list is refused above 4 MB, and the byte budget and time limit stop the reads.

## Correctness properties

Each property names the test that checks it. Later reviews cite these IDs.

- P1 Safe paths: any path that `safeRepoPath` returns has no empty, `.` or `..` segment, and no leading slash or backslash. (src/lib/codeStudyPaths.property.test.ts)
- P2 Selection bound: `chooseFiles` never returns more files than the mode allows, never repeats a file, and never chooses an excluded file. (src/lib/codeStudyPaths.property.test.ts, src/lib/codeStudyModes.test.ts)
- P3 Entry points accounted: every entry point is either chosen or listed as not read with a reason. (src/lib/codeStudyPaths.property.test.ts)
- P4 Redaction: `redactLine` removes a token body of any valid length from the line it sits in. (src/lib/codeStudyPaths.property.test.ts)
- P5 Glob matching: `globMatch` never throws. (src/lib/codeStudyModes.test.ts)
- P6 Manifest safety: every path `readPackageManifest` declares is safe, and it never throws. (src/lib/codeStudyProperties.test.ts)
- P7 Workspace bound: `discoverWorkspaces` never returns more than its limit, and never an excluded directory. (src/lib/codeStudyProperties.test.ts)
- P8 Tree accounting: files, unsafe blobs and non-blobs add up to the number of entries. (src/lib/codeStudyProperties.test.ts)
- P9 Coverage identity: selected files = read + partly read + selected files not read, for any mix of answers. (src/lib/codeStudyProperties.test.ts)
- P10 Purity: no file in `src/lib/codeStudy*.ts` imports from `@/server` or calls `fetch`. (src/lib/codeStudyIsolation.test.ts)

## Deliberate-bug checks

These are checks a reviewer can run in a scratch copy. Each one should make a named test fail.

1. Remove the exclusion test in `discoverWorkspaces`. Expect the workspace exclusion test in src/lib/codeStudyModes.test.ts to fail.
2. Remove the time-limit term from the `complete` expression in `finishStudy`. Expect the time-limit test in src/server/codeStudyService.modes.test.ts to fail.
3. Remove `<>` from the escape set in `escapeMd`. Expect no test to fail, which is a known gap.