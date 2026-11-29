import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatRepoUrl, isValidOwner, isValidRepo, parseRepoUrl } from "./repoUrl";
import { reportPath, shareUrl } from "./shareLink";

describe("share links", () => {
  it("builds the report path and the full share URL", () => {
    expect(reportPath({ owner: "vercel", repo: "next.js" })).toBe("/report/vercel/next.js");
    expect(shareUrl("https://seance.example", { owner: "atom", repo: "atom" })).toBe("https://seance.example/report/atom/atom");
  });

  it("round-trips: a share link regenerates the same repo", () => {
    const owner = fc.stringMatching(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/);
    const repo = fc.stringMatching(/^[A-Za-z0-9._-]{1,100}$/).filter(isValidRepo);
    fc.assert(
      fc.property(owner, repo, (o, r) => {
        expect(isValidOwner(o)).toBe(true);
        const [, , encodedOwner, encodedRepo] = reportPath({ owner: o, repo: r }).split("/");
        const back = parseRepoUrl(formatRepoUrl(decodeURIComponent(encodedOwner ?? ""), decodeURIComponent(encodedRepo ?? "")));
        expect(back).toEqual({ ok: true, value: { owner: o, repo: r } });
      }),
    );
  });
});
