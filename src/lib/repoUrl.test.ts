import { describe, expect, it } from "vitest";
import { formatRepoUrl, parseRepoUrl, repoKey } from "./repoUrl";

const expected = { ok: true, value: { owner: "vercel", repo: "next.js" } };

describe("parseRepoUrl: accepted forms", () => {
  it.each([
    "https://github.com/vercel/next.js",
    "https://github.com/vercel/next.js/",
    "https://github.com/vercel/next.js.git",
    "https://github.com/vercel/next.js.git/",
    "https://www.github.com/vercel/next.js",
    "https://github.com/vercel/next.js/tree/main",
    "https://github.com/vercel/next.js/tree/canary/packages/next",
    "https://github.com/vercel/next.js/blob/main/README.md",
    "https://github.com/vercel/next.js?tab=readme-ov-file",
    "https://github.com/vercel/next.js#readme",
    "HTTPS://GitHub.com/vercel/next.js",
    "  https://github.com/vercel/next.js  ",
  ])("%s", (input) => {
    expect(parseRepoUrl(input)).toEqual(expected);
  });

  it("preserves owner and repo case", () => {
    expect(parseRepoUrl("https://github.com/Mojombo/Jekyll")).toEqual({
      ok: true,
      value: { owner: "Mojombo", repo: "Jekyll" },
    });
  });
});

describe("parseRepoUrl: rejected input", () => {
  it.each([
    ["https://gitlab.com/owner/repo", "NOT_GITHUB"],
    ["https://bitbucket.org/owner/repo", "NOT_GITHUB"],
    ["https://github.com.evil.com/owner/repo", "NOT_GITHUB"],
    ["https://evil.com/github.com/owner/repo", "NOT_GITHUB"],
    ["https://github.com:443/owner/repo", "NOT_GITHUB"],
    ["https://gist.github.com/owner/repo", "NOT_GITHUB"],
    ["http://github.com/owner/repo", "NOT_GITHUB"],
    ["github.com/owner/repo", "NOT_GITHUB"],
    ["javascript:alert(1)", "UNSAFE_CHARACTERS"],
    ["not a url", "UNSAFE_CHARACTERS"],
  ])("%s -> %s", (input, reason) => {
    expect(parseRepoUrl(input)).toEqual({ ok: false, error: reason });
  });

  it.each([
    "",
    "   ",
    "https://github.com",
    "https://github.com/",
    "https://github.com/owner",
    "https://github.com/owner/",
    "https://github.com//repo",
    "https://github.com/owner/.git",
  ])("missing owner or repo: %j", (input) => {
    expect(parseRepoUrl(input)).toEqual({ ok: false, error: "MISSING_PARTS" });
  });

  it.each([
    "https://github.com/own er/repo",
    "https://github.com/owner/re po",
    "https://github.com/owner/<script>",
    "https://github.com/owner/repo%2F..",
    "https://github.com/owner/repo\\..",
    "https://github.com@evil.com/owner/repo",
    "https://user:pass@github.com/owner/repo",
    "https://github.com/owner/re\npo",
    "https://github.com/owner/re\tpo",
    "https://github.com/owner/'repo'",
    "https://github.com/-owner/repo",
    "https://github.com/owner-/repo",
    "https://github.com/owner_name/repo",
    "https://github.com/owner/..",
    "https://github.com/owner/.",
    `https://github.com/${"a".repeat(40)}/repo`,
    `https://github.com/owner/${"r".repeat(101)}`,
    `https://github.com/owner/repo/${"x".repeat(2100)}`,
  ])("unsafe: %j", (input) => {
    expect(parseRepoUrl(input)).toEqual({ ok: false, error: "UNSAFE_CHARACTERS" });
  });
});

describe("formatRepoUrl and repoKey", () => {
  it("formats the canonical URL", () => {
    expect(formatRepoUrl("vercel", "next.js")).toBe("https://github.com/vercel/next.js");
  });

  it("builds a case-insensitive key", () => {
    expect(repoKey({ owner: "Mojombo", repo: "Jekyll" })).toBe(repoKey({ owner: "mojombo", repo: "jekyll" }));
  });
});
