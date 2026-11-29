import type { RepoRef } from "./repoUrl";

/**
 * Example repositories, checked against the GitHub API on 2026-11-28:
 * - atom/atom and ariya/phantomjs are archived, so they are dead.
 * - douglascrockford/JSON-js is not archived, has 0 open issues and 0 open pull requests, its last
 *   human commit is from 2023-05-10, and its README has no deprecated or moved phrases: complete.
 */
export const EXAMPLE_GRAVES: readonly (RepoRef & { blurb: string })[] = [
  { owner: "atom", repo: "atom", blurb: "A hackable text editor" },
  { owner: "ariya", repo: "phantomjs", blurb: "A scriptable headless browser" },
  { owner: "douglascrockford", repo: "JSON-js", blurb: "Finished, not dead" },
];
