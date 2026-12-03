# Code study: requirements

Status: implemented in three modes (Standard 12 files, Deep 30, Extensive 50) with npm and pnpm workspace discovery. Not built: AI analysis of the code, mapping generated output to source, Go, Rust and Python entry points beyond file-name conventions, and Cargo or Lerna workspaces.

## 1. What the section shows

1. The report has a "Code study" card. It shows how many files were read out of how many were found, the mode, the workspace packages, an architecture overview, the entry points with whether each was read, the license, and the notes.
2. The card has a download, `CODE_STUDY.md`. The file holds the coverage table, the folder map, the architecture overview, the packages, the stack, the entry points, the files read, key symbols, dependencies, the files not read with the reason, and the notes.
3. Every number, name and finding comes from code. Nothing is run or installed. File text is shown as plain text only.

## 2. Modes

4. Standard runs on page load. Deep and Extensive run only when the reader presses a button, through `POST /api/report/code/deep` with `{ url, mode }`.

| Mode | Files | Byte budget | Workspace manifests | Time limit |
| --- | --- | --- | --- | --- |
| Standard | 12 | 480 KB | 3 | 25 s |
| Deep | 30 | 900 KB | 6 | 45 s |
| Extensive | 50 | 1.5 MB | 12 | 70 s |

5. A read is not started when it could pass the byte budget or after the time limit. Every file skipped this way is listed with the reason, "byte budget reached" or "time limit reached". A study stopped by the time limit is incomplete and is not cached. A study stopped by the byte budget is the same every time, so it is cached.
6. Deep and Extensive have their own rate limit: 2 a minute per IP and 2 a minute across all callers. The Standard study has its own limit: 10 a minute per IP and 15 a minute across all callers, apart from the report sections. Each per-IP limit is at or below its shared limit, so the per-IP limit can bind.

## 3. Which files are read

7. One recursive file list of the default branch is requested. It is refused when it is longer than 4 MB. Its folders, submodules and unsafe paths are counted, never read.
8. The root `package.json` is read first. If the list has `pnpm-workspace.yaml`, that is read too. Both count toward the file limit.
9. The package globs (`workspaces` in `package.json`, or `packages:` in `pnpm-workspace.yaml`, with `!` exclusions) are matched against the file list. Each matching directory with a `package.json` is a workspace package. Its manifest is read, up to the mode's limit. The others are counted and named in a note.
10. Files are chosen in this order: README, license, root and workspace manifests; confirmed entry points, one package after another; inferred entry points; bootstrap files, API routes and data access files (a few of each, nearest the top first); the largest code files in source folders; one configuration file; the representative tests.
11. Excluded, and never read: files that look like secrets, lockfiles, minified files and source maps, vendored folders, generated output folders (`dist`, `build`, `out`, `coverage`, and similar), and binary or image files.
12. Each file is read up to 40 KB. A longer file is cut and marked "partly read".

## 4. Entry points

13. A path that a `package.json` declares (`main`, `module`, `bin`, `exports`) is "confirmed" if it is in the file list, and "uncertain" if it is not. In a workspace package the path is joined to the package directory, and the entry names its package. Type declarations (`.d.ts`) are not entry points.
14. A framework or file-name convention (a Next.js route or page, `cmd/*/main.go`, `src/main.rs`, a top-level `main.py`) is "inferred".
15. An index file with no manifest reference is "uncertain", not an entry point. This covers the root, `src/`, and each workspace package.
16. Every entry point that is not read is listed with the reason. Entry points are never dropped silently. At most 200 are listed, and a note gives the number left out.

## 5. Honesty and safety

17. A file GitHub did not answer for is listed as not read, with the reason, and the study is marked incomplete. Incomplete studies are not cached.
18. Quoted lines are redacted for token shapes and secret-looking assignments before they are shown. The download uses the same redacted text.
19. Symbols come from line patterns and are labelled approximate. They are found only in TypeScript, JavaScript and Python files.
20. The architecture overview is read from folder names and is labelled approximate.
21. Repository paths and text are validated before use. A path with `..`, a leading slash, a backslash or a control character is refused, including a path declared in a manifest.

## 6. Cost

22. One uncached study makes at most 1 + the mode's file limit GitHub calls: 13, 31 or 51. The root and workspace manifests are inside that count.
23. File text that was read is kept in memory for 10 minutes (at most 200 files, about 8 MB), so a Deep study after a Standard one reads only the files Standard did not.
24. A request is sent at most 3 times, and only after a 500, 502, 503 or 504 answer.
25. The study needs `GITHUB_TOKEN` for a useful rate. Without it, GitHub's limit of 60 requests an hour allows about four Standard studies an hour, one Deep study, or one Extensive study. With a token, the 5,000 limit allows about 380, 160 or 98 uncached studies an hour.
