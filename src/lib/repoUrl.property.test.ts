import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRepoUrl, isValidRepo, parseRepoUrl } from "./repoUrl";

const owner = fc.stringMatching(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/);
const repo = fc.stringMatching(/^[A-Za-z0-9._-]{1,100}$/).filter(isValidRepo);

const decoration = fc.record({
  www: fc.boolean(),
  upperHost: fc.boolean(),
  git: fc.boolean(),
  slash: fc.boolean(),
  extra: fc.constantFrom("", "/tree/main", "/blob/main/README.md", "/issues", "?tab=readme", "#readme"),
});

describe("P7: URL round-trip", () => {
  it("parse(format(owner, repo)) returns the same owner and repo", () => {
    fc.assert(
      fc.property(owner, repo, (o, r) => {
        expect(parseRepoUrl(formatRepoUrl(o, r))).toEqual({ ok: true, value: { owner: o, repo: r } });
      }),
    );
  });

  it("still round-trips with www., .git, a trailing slash, or an extra path", () => {
    fc.assert(
      fc.property(owner, repo, decoration, (o, r, d) => {
        const host = `${d.www ? "www." : ""}${d.upperHost ? "GitHub.com" : "github.com"}`;
        const url = `https://${host}/${o}/${r}${d.git ? ".git" : ""}${d.slash ? "/" : ""}${d.extra}`;
        expect(parseRepoUrl(url)).toEqual({ ok: true, value: { owner: o, repo: r } });
      }),
    );
  });
});
