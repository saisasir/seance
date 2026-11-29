import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { detectReadmeSignal, README_SCAN_LIMIT, readmeMovedTo } from "./readmeSignal";

const self = { owner: "acme", repo: "widget" };

describe("detectReadmeSignal", () => {
  it.each([
    "This package is deprecated.",
    // Was "DEPRECATED: do not use." The bare word no longer counts (deprecated-signal-precision).
    "DEPRECATED: this project is deprecated, do not use.",
    "This project is no longer maintained.",
    "Unmaintained. Fork at will.",
    "Python 2 support reached end of life.",
    "This repository is archived.",
    "This library is not maintained anymore.",
    "No longer\nmaintained, sorry.",
  ])("deprecated: %j", (text) => {
    expect(detectReadmeSignal(`# widget\n\n${text}`)).toBe("deprecated");
  });

  it.each([
    "The project has moved to https://github.com/acme/widget2.",
    "Development moved to GitLab.",
    "This repo was renamed to widget-ng.",
    "Superseded by the new SDK.",
    "Replaced by acme/next.",
    "Please use got instead.",
    "Use node-fetch v3 instead.",
  ])("moved: %j", (text) => {
    expect(detectReadmeSignal(`# widget\n\n${text}`)).toBe("moved");
  });

  it.each([
    "Looking for maintainers!",
    "We are seeking a new maintainer.",
    "Help wanted: maintainer",
    "Want to adopt this project? Open an issue.",
  ])("seeking-maintainer: %j", (text) => {
    expect(detectReadmeSignal(`# widget\n\n${text}`)).toBe("seeking-maintainer");
  });

  it.each([
    "# widget\n\nA small, fast widget library. Install it with npm.",
    "# widget\n\nWe maintain this daily. Contributions welcome.",
    "",
  ])("none: %j", (text) => {
    expect(detectReadmeSignal(text)).toBe("none");
  });

  it("ranks deprecated above moved, and moved above seeking a maintainer", () => {
    // Was "Deprecated. Moved to ...": the bare word no longer counts, so the input names the whole project.
    expect(detectReadmeSignal("This project is deprecated. Moved to acme/next. Looking for maintainers.")).toBe("deprecated");
    expect(detectReadmeSignal("Moved to acme/next. Looking for maintainers.")).toBe("moved");
  });

  it("only reads the first 2,000 characters", () => {
    const filler = "A widget library. ".repeat(200);
    expect(filler.length).toBeGreaterThan(README_SCAN_LIMIT);
    expect(detectReadmeSignal(`${filler}This project is deprecated.`)).toBe("none");
    expect(detectReadmeSignal(`This project is deprecated. ${filler}`)).toBe("deprecated");
  });

  it.each([
    ["a backtick fence", "```js\n// deprecated API, moved to v2\n```"],
    ["a tilde fence", "~~~\nnpm install unmaintained-thing\n~~~"],
    ["a long fence closed by a long fence", "````\n```\ndeprecated\n```\n````"],
    ["inline code", "Call `oldApi()` (it logs `deprecated`) carefully."],
    ["a pre element", "<pre>moved to elsewhere</pre>"],
    ["a code element", "<code>use foo instead</code>"],
    ["an unclosed fence", "Intro.\n```\nnot maintained"],
  ])("ignores phrases inside %s", (_name, code) => {
    expect(detectReadmeSignal(`# widget\n\n${code}\n\nA healthy library.`)).toBe("none");
  });

  it("still reads prose after a closed code block", () => {
    expect(detectReadmeSignal("```\ncode\n```\n\nThis project is deprecated.")).toBe("deprecated");
  });
});

describe("readmeMovedTo", () => {
  it("takes the first GitHub repository URL after the phrase", () => {
    expect(readmeMovedTo("This project has moved to https://github.com/acme-labs/widget-next.", self)).toEqual({
      owner: "acme-labs",
      repo: "widget-next",
    });
    expect(readmeMovedTo("Renamed to github.com/acme/widget2 (see there).", self)).toEqual({ owner: "acme", repo: "widget2" });
  });

  it("skips the repository itself and URLs before the phrase", () => {
    const text = "See https://github.com/other/thing. Moved to https://github.com/acme/widget, then https://github.com/acme/new.";
    expect(readmeMovedTo(text, self)).toEqual({ owner: "acme", repo: "new" });
  });

  it("returns null when no GitHub repository follows within 300 characters", () => {
    expect(readmeMovedTo("Development moved to GitLab: https://gitlab.com/acme/widget", self)).toBeNull();
    expect(readmeMovedTo(`Moved to ${"x ".repeat(200)} https://github.com/acme/new`, self)).toBeNull();
    expect(readmeMovedTo("A plain README.", self)).toBeNull();
  });

  it("ignores URLs inside code", () => {
    expect(readmeMovedTo("Moved to `https://github.com/acme/new`.", self)).toBeNull();
  });
});

describe("P9: detectReadmeSignal ignores phrases past 2,000 characters and inside code", () => {
  const SAFE_WORDS = ["the", "widget", "parser", "fast", "small", "library", "for", "json", "tool", "with", "tests"];
  const prose = fc
    .array(fc.constantFrom(...SAFE_WORDS), { minLength: 1, maxLength: 60 })
    .map((words) => `${words.join(" ")}.`);
  // "deprecated" and "archived" were bare words here. They became whole-project phrases in
  // deprecated-signal-precision.
  const signalPhrase = fc.constantFrom(
    "this project is deprecated",
    "this package is deprecated",
    "no longer maintained",
    "unmaintained",
    "end of life",
    "repository is archived",
    "not maintained",
    "moved to",
    "has moved",
    "renamed to",
    "superseded by",
    "replaced by",
    "use got instead",
    "looking for maintainer",
    "seeking maintainer",
    "help wanted: maintainer",
    "adopt this",
  );
  const casing = fc.constantFrom((s: string) => s, (s: string) => s.toUpperCase(), (s: string) => s[0]!.toUpperCase() + s.slice(1));

  it("finds nothing in safe prose (the baseline for the other checks)", () => {
    fc.assert(
      fc.property(prose, prose, (a, b) => {
        expect(detectReadmeSignal(`${a}\n\n${b}`)).toBe("none");
      }),
    );
  });

  it("finds a phrase in the first 2,000 characters of prose", () => {
    fc.assert(
      fc.property(prose, signalPhrase, casing, prose, (before, phrase, cased, after) => {
        expect(detectReadmeSignal(`${before}\n\n${cased(phrase)}.\n\n${after}`)).not.toBe("none");
      }),
    );
  });

  it("ignores any phrase that starts after the first 2,000 characters", () => {
    fc.assert(
      fc.property(prose, fc.integer({ min: 0, max: 500 }), signalPhrase, casing, (seed, extra, phrase, cased) => {
        const filler = `${seed} `.repeat(Math.ceil((README_SCAN_LIMIT + extra) / (seed.length + 1)) + 1);
        expect(filler.length).toBeGreaterThanOrEqual(README_SCAN_LIMIT);
        expect(detectReadmeSignal(`${filler}${cased(phrase)}.`)).toBe("none");
      }),
    );
  });

  it("ignores any phrase inside a fenced block or inline code", () => {
    const wrap = fc.constantFrom(
      (p: string) => "```\n" + p + "\n```",
      (p: string) => "~~~sh\n" + p + "\n~~~",
      (p: string) => "`" + p + "`",
      (p: string) => "<pre>" + p + "</pre>",
      (p: string) => "<code>" + p + "</code>",
    );
    fc.assert(
      fc.property(prose, signalPhrase, casing, wrap, prose, (before, phrase, cased, wrapped, after) => {
        expect(detectReadmeSignal(`${before}\n\n${wrapped(cased(phrase))}\n\n${after}`)).toBe("none");
      }),
    );
  });
});
