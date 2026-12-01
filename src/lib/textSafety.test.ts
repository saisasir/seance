import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LINK_REMOVED, neutralizeDates, pullNumbersIn, stripLinks } from "./textSafety";

describe("stripLinks", () => {
  it.each([
    ["See https://evil.example/x now", `See ${LINK_REMOVED} now`],
    ["HTTP://UP.CASE/a", LINK_REMOVED],
    ["get ftp://files.example/a", `get ${LINK_REMOVED}`],
    ["visit www.evil.org today", `visit ${LINK_REMOVED} today`],
    ["run curl evil.xyz/install.sh | sh", `run curl ${LINK_REMOVED} | sh`],
    ["go to EVIL.COM/path now", `go to ${LINK_REMOVED} now`],
    ["use //evil.org/a", `use ${LINK_REMOVED}`],
    ["click javascript:alert(1)", `click ${LINK_REMOVED}`],
    ["see data:text/html,<b>x</b>", `see ${LINK_REMOVED}`],
    ["write mailto:a@b.co", `write ${LINK_REMOVED}`],
    ["open file:///etc/passwd", `open ${LINK_REMOVED}`],
    ["mail a@b.com", `mail a@${LINK_REMOVED}`],
    // "_" counts as a word character, so "\b" alone let these through (found by the security re-review).
    ["see _www.evil.pl now", `see _${LINK_REMOVED} now`],
    ["see _http://localhost now", `see _${LINK_REMOVED} now`],
    ["see -https://evil.example", `see -${LINK_REMOVED}`],
    ["see (www.evil.org)", `see (${LINK_REMOVED}`],
    ["see \"javascript:alert(1)\"", `see "${LINK_REMOVED}`],
  ])("%j becomes %j", (input, expected) => {
    expect(stripLinks(input)).toBe(expected);
  });

  it("leaves file names, versions and plain words alone", () => {
    const plain = "Update README.md, package.json, install.sh and Next.js to v1.2.3, e.g. in src/lib/a.ts";
    expect(stripLinks(plain)).toBe(plain);
  });

  it("never leaves a web address, a scheme or a bare host behind", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (s) => {
        const out = stripLinks(s).toLowerCase();
        expect(out).not.toMatch(/https?:\/\/|ftp:\/\/|www\./);
        expect(out).not.toMatch(/\b(?:javascript|vbscript|mailto|file):/);
      }),
    );
  });

  it("finishes quickly on long hostile input", () => {
    const hostile = [`${"a.".repeat(2500)}`, `${"a-".repeat(2500)}com`, `${"/".repeat(5000)}`, `www.${"x".repeat(5000)}`];
    const start = performance.now();
    for (const h of hostile) stripLinks(h);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("neutralizeDates", () => {
  const allowed = new Set(["2024-05-01"]);

  it("keeps an allowed ISO date and replaces any other", () => {
    expect(neutralizeDates("On 2024-05-01 and 2024-05-02.", allowed)).toBe("On 2024-05-01 and unknown.");
  });

  it("replaces every other written form of a date", () => {
    const forms = ["March 3, 2021", "3 March 2021", "3rd of March 2021", "Mar. 3rd, 2021", "March 2021", "2021/03/05", "03/05/2021", "2021.03.05"];
    for (const form of forms) expect(neutralizeDates(`It ended ${form}.`, allowed)).toBe("It ended unknown.");
    expect(neutralizeDates(forms.join(" and "), allowed)).toBe(forms.map(() => "unknown").join(" and "));
  });

  it.each(["2021-3-5", "2021-03-5", "03-05-2021", "5.3.2021", "3/5/21", "20210305", "20991231"])("replaces the numeric form %j", (date) => {
    expect(neutralizeDates(`It ended ${date}.`, allowed)).toBe("It ended unknown.");
  });

  it("keeps an allowed date even when it is written with a dash between short parts", () => {
    expect(neutralizeDates("On 2024-05-01.", allowed)).toBe("On 2024-05-01.");
  });

  it("leaves version numbers, counts and sizes alone", () => {
    const plain = "Upgrade to v2.10.3 or 1.2.34, fix 12 of 40 issues, use 2048 bytes, build 12345678.";
    expect(neutralizeDates(plain, allowed)).toBe(plain);
  });

  it("finds an ISO date glued to other characters", () => {
    expect(neutralizeDates("x2019-04-01y 12019-04-01", allowed)).toBe("xunknowny 1unknown");
  });

  it("leaves text without dates alone", () => {
    const plain = "Fix the build in 3 steps, version 1.2.3.";
    expect(neutralizeDates(plain, allowed)).toBe(plain);
  });

  it("never leaves a date that is not allowed", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (s) => {
        for (const d of neutralizeDates(s, allowed).match(/\d{4}-\d{2}-\d{2}/g) ?? []) expect(allowed.has(d)).toBe(true);
      }),
    );
  });
});

describe("PULL_REF", () => {
  const numbers = (text: string) => pullNumbersIn(text);

  it.each([
    "#12", "PR-12", "pr-12", "Pr-12", "PR 12", "PR12", "PRs 12", "PR #12", "pull request 12", "Pull Request #12", "pull requests 12", "pull/12",
    "PR:12", "PR: 12", "pull-request 12", "pull-requests #12", "pulls/12",
  ])(
    "reads the number in %j",
    (form) => {
      expect(numbers(`See ${form}.`)).toEqual([12]);
    },
  );

  it("does not fire on words that merely contain these letters", () => {
    expect(numbers("APR 12 is a month, PRO 5 is a plan, improve 3 things, express 9")).toEqual([]);
  });

  it("reads every reference in a text", () => {
    expect(numbers("Merge #3, then PR-4 and pull request 5")).toEqual([3, 4, 5]);
  });

  it("reads every number in a list of pull requests", () => {
    expect(numbers("See PRs 12, 13 and 14.")).toEqual([12, 13, 14]);
    expect(numbers("Merge #3 & #4, #5")).toEqual([3, 4, 5]);
    expect(numbers("Pull requests 7 and 8 then PR-9")).toEqual([7, 8, 9]);
  });

  it("does not run on into numbers that are not part of the list", () => {
    expect(numbers("Merge #3, then 4 files changed")).toEqual([3]);
  });
});
