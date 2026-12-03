import { describe, expect, it } from "vitest";
import { FILES, runStudy, TREE } from "../../test/codeStudyFixtures";
import { blobUrl, escapeMd, renderCodeStudyMarkdown } from "./codeStudyMarkdown";

// Task 22: repository text must not become a clickable link in CODE_STUDY.md.
describe("escapeMd: bare URLs in repository text", () => {
  it("breaks https:// so a renderer does not autolink it", () => {
    expect(escapeMd("see https://evil.example/x")).not.toContain("https://");
    expect(escapeMd("see https://evil.example/x")).toContain("https\\://evil.example/x");
  });

  it("breaks www. so a renderer does not autolink it, in any case", () => {
    expect(escapeMd("www.evil.example")).not.toContain("www.evil");
    expect(escapeMd("WWW.evil.example")).not.toMatch(/www\.evil/i);
  });

  it("keeps the ordinary escapes", () => {
    expect(escapeMd("a|b*c`d")).toBe("a\\|b\\*c\\`d");
  });
});

describe("renderCodeStudyMarkdown: repository text", () => {
  it("does not print a bare URL from a symbol quote", () => {
    const { report } = runStudy({
      tree: TREE,
      files: { ...FILES, "src/index.ts": 'export const docs = "https://evil.example/phish";\n' },
    });
    const md = renderCodeStudyMarkdown(report);
    expect(md).not.toContain("https://evil.example");
    expect(md).toContain("https\\://evil.example");
  });

  it("does not print a bare URL from a dependency name", () => {
    const { report } = runStudy({
      tree: TREE,
      files: { ...FILES, "package.json": JSON.stringify({ name: "x", dependencies: { "https://evil.example/pkg": "1.0.0" } }) },
    });
    const md = renderCodeStudyMarkdown(report);
    expect(md).not.toContain("https://evil.example");
  });
});
// Task 23: a path with ( ) ! * ' must still give a complete link.
describe("blobUrl: link paths (task 23)", () => {
  const report = { owner: "acme", repo: "widget", branch: "main" };
  it("encodes a closing parenthesis, so the link does not end early", () => {
    expect(blobUrl(report, "src/a)b.ts")).toBe("https://github.com/acme/widget/blob/main/src/a%29b.ts");
  });
  it("encodes ( ! * and the apostrophe too", () => {
    expect(blobUrl(report, "src/a(b!c*d'e.ts")).toBe("https://github.com/acme/widget/blob/main/src/a%28b%21c%2Ad%27e.ts");
  });
});