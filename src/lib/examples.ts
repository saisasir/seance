import type { RepoRef } from "./repoUrl";

/** Well-known repositories that are archived on GitHub, so the examples really are graves. */
export const EXAMPLE_GRAVES: readonly (RepoRef & { blurb: string })[] = [
  { owner: "atom", repo: "atom", blurb: "A hackable text editor" },
  { owner: "ariya", repo: "phantomjs", blurb: "A scriptable headless browser" },
  { owner: "palantir", repo: "tslint", blurb: "A TypeScript linter" },
];
