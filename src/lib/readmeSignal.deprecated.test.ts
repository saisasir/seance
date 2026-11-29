import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CLAUDE_CODE_README, CLAUDE_CODE_SENTENCE } from "../../test/claudeCodeReadme";
import { detectReadmeSignal } from "./readmeSignal";

const WHOLE_PROJECT = [
  "no longer maintained",
  "not maintained",
  "unmaintained",
  "end of life",
  "end-of-life",
  "this project is deprecated",
  "this repository is deprecated",
  "this package is deprecated",
  "this library is deprecated",
  "this repo is deprecated",
  "project is archived",
  "repository is archived",
];

/** Sentences that deprecate or archive one part of a project, not the project. */
const PART_ONLY = [
  CLAUDE_CODE_SENTENCE,
  "**NPM (Deprecated):**",
  "The old API is deprecated.",
  "Deprecated since v2.",
  "DEPRECATED: the `--legacy` flag.",
  "The v1 branch is archived.",
  "Old releases are archived on the wiki.",
  "Archived builds live in the releases page.",
  "This option is deprecated and will be removed.",
  "Deprecated",
  "archived",
];

describe("the claude-code README", () => {
  it("is not deprecated: it deprecates one install method, not the project", () => {
    expect(detectReadmeSignal(CLAUDE_CODE_README)).toBe("none");
    expect(detectReadmeSignal(CLAUDE_CODE_SENTENCE)).toBe("none");
  });
});

describe("deprecated phrases are about the whole project", () => {
  it.each(WHOLE_PROJECT)("%j is deprecated", (phrase) => {
    expect(detectReadmeSignal(`# widget\n\nNote: ${phrase}.`)).toBe("deprecated");
  });

  it.each(PART_ONLY)("%j is not deprecated", (text) => {
    expect(detectReadmeSignal(`# widget\n\n${text}`)).toBe("none");
  });

  it("matches across a line break and in any case", () => {
    expect(detectReadmeSignal("This\nproject is\ndeprecated.")).toBe("deprecated");
    expect(detectReadmeSignal("THIS REPOSITORY IS ARCHIVED.")).toBe("deprecated");
    expect(detectReadmeSignal("This Library Is Deprecated")).toBe("deprecated");
  });

  it("matches whole words only", () => {
    expect(detectReadmeSignal("This project is deprecatedish.")).toBe("none");
    expect(detectReadmeSignal("Subproject is archived.")).toBe("none");
  });

  it("does not take a negated whole-project phrase as deprecated", () => {
    expect(detectReadmeSignal("This project is not deprecated.")).toBe("none");
    expect(detectReadmeSignal("This repository is not archived.")).toBe("none");
  });
});

describe("negation rules from readme-signal-precision still apply", () => {
  it("does not add 'no longer actively maintained' to the deprecated phrases", () => {
    expect(detectReadmeSignal("This project is no longer actively maintained.")).toBe("none");
  });

  it("keeps a negated positive phrase from suppressing a weak move phrase", () => {
    expect(detectReadmeSignal("Superseded by v2. It is no longer actively maintained.")).toBe("moved");
  });

  it("does not let positive phrases hide a deprecated phrase", () => {
    expect(detectReadmeSignal("This package is deprecated, but still maintained for security fixes.")).toBe("deprecated");
    expect(detectReadmeSignal("No longer maintained. Still supported by the community.")).toBe("deprecated");
  });
});

describe("ranking", () => {
  it("keeps deprecated above moved, and lets a part-only deprecation fall through to moved", () => {
    expect(detectReadmeSignal("This project is deprecated. Moved to acme/next. Looking for maintainers.")).toBe("deprecated");
    expect(detectReadmeSignal("The old API is deprecated. Moved to acme/next.")).toBe("moved");
    expect(detectReadmeSignal("Deprecated since v2. Looking for maintainers.")).toBe("seeking-maintainer");
  });
});

// --- properties ---

const SAFE_WORDS = ["the", "widget", "parser", "fast", "small", "library", "for", "json", "tool", "with", "tests", "install", "npm"];
const prose = fc.array(fc.constantFrom(...SAFE_WORDS), { minLength: 1, maxLength: 40 }).map((words) => `${words.join(" ")}.`);
const casing = fc.constantFrom((s: string) => s, (s: string) => s.toUpperCase(), (s: string) => s[0]!.toUpperCase() + s.slice(1));

describe("properties", () => {
  it("P3: 'this project is deprecated' is detected anywhere in prose", () => {
    fc.assert(
      fc.property(prose, casing, prose, (before, cased, after) => {
        expect(detectReadmeSignal(`${before}\n\n${cased("this project is deprecated")}.\n\n${after}`)).toBe("deprecated");
      }),
    );
  });

  it("P3: deprecating one part ('Installation via npm', 'the old API', 'since v2') is never detected", () => {
    const part = fc.constantFrom(
      "Installation via npm is deprecated",
      "the old API is deprecated",
      "deprecated since v2",
      "the npm package is deprecated",
      "this method is deprecated",
      "the v1 branch is archived",
    );
    fc.assert(
      fc.property(prose, part, casing, prose, (before, phrase, cased, after) => {
        expect(detectReadmeSignal(`${before}\n\n${cased(phrase)}.\n\n${after}`)).toBe("none");
      }),
    );
  });
});

// ---- signal-depth, Group 4: more whole-project phrases ----

const SIGNAL_DEPTH_PHRASES = [
  "this project is now deprecated",
  "the project is deprecated",
  "this crate is deprecated",
  "this module is deprecated",
  "this tool is deprecated",
  "this app is deprecated",
  "is fully deprecated",
];

describe("signal-depth phrases", () => {
  it.each(SIGNAL_DEPTH_PHRASES)("%j is deprecated", (phrase) => {
    expect(detectReadmeSignal(`# widget\n\nNote: ${phrase}.`)).toBe("deprecated");
  });

  it("keeps the code-block, negation-free, and 2,000-character rules for the new phrases", () => {
    expect(detectReadmeSignal("```\nThis crate is deprecated.\n```")).toBe("none");
    expect(detectReadmeSignal("Call `the project is deprecated` in tests.")).toBe("none");
    expect(detectReadmeSignal(`${"A widget library. ".repeat(200)}This crate is deprecated.`)).toBe("none");
    expect(detectReadmeSignal("This crate is not deprecated.")).toBe("none");
  });

  it("P10: 'Installation via npm is deprecated' and 'the old API is deprecated' never produce the signal; the new phrases do", () => {
    const part = fc.constantFrom("Installation via npm is deprecated", "the old API is deprecated");
    fc.assert(
      fc.property(prose, part, fc.constantFrom(...SIGNAL_DEPTH_PHRASES), casing, prose, (before, partOnly, whole, cased, after) => {
        expect(detectReadmeSignal(`${before}\n\n${cased(partOnly)}.\n\n${after}`)).toBe("none");
        expect(detectReadmeSignal(`${before}\n\n${cased(whole)}.\n\n${after}`)).toBe("deprecated");
      }),
    );
  });
});
