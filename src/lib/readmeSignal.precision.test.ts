import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { detectReadmeSignal, README_SCAN_LIMIT, readmeMovedTo } from "./readmeSignal";

const self = { owner: "acme", repo: "widget" };

/** The start of zenazn/goji's README, checked against the GitHub API on 2026-11-29. */
const GOJI_README = [
  "Goji",
  "====",
  "Goji is a minimalistic web framework that values composability and simplicity.",
  "This project has been superseded by a new version of Goji by the same",
  "author, which has very similar primitives and semantics, but has been updated to",
  "reflect several years of experience with this library and the surrounding Go",
  "ecosystem. This project is still well-loved and well-maintained, and will be for",
  "the foreseeable future, but new projects are encouraged to use `goji.io`",
  "instead.",
].join("\n");

describe("the goji README", () => {
  it("is not a moved project, because it says it is still well-maintained", () => {
    expect(detectReadmeSignal(GOJI_README)).toBe("none");
  });

  it("names no new location", () => {
    expect(readmeMovedTo(`${GOJI_README}\nSee https://github.com/goji/goji for the new version.`, { owner: "zenazn", repo: "goji" })).toBeNull();
  });
});

const WEAK = ["Superseded by the new SDK.", "Replaced by the v2 package.", "Please use got instead.", "Use node-fetch v3 instead."];
const POSITIVE = [
  "It is still maintained.",
  "The project is well-maintained.",
  "The project is well maintained.",
  "It is actively maintained.",
  "It is still supported.",
  "Still\nmaintained by the core team.",
  "STILL SUPPORTED.",
];

describe("weak move phrases need no maintenance-positive phrase", () => {
  it.each(WEAK.flatMap((weak) => POSITIVE.map((positive) => [weak, positive] as const)))(
    "%j with %j is none, in either order",
    (weak, positive) => {
      expect(detectReadmeSignal(`# widget\n\n${weak} ${positive}`)).toBe("none");
      expect(detectReadmeSignal(`# widget\n\n${positive} ${weak}`)).toBe("none");
    },
  );

  it.each(WEAK)("%j alone is still moved", (weak) => {
    expect(detectReadmeSignal(`# widget\n\n${weak}`)).toBe("moved");
  });

  it("falls through to seeking-maintainer when a suppressed weak phrase was the only move", () => {
    expect(detectReadmeSignal("Superseded by v2. Looking for maintainers. Still maintained.")).toBe("seeking-maintainer");
    expect(detectReadmeSignal("Superseded by v2. Looking for maintainers.")).toBe("moved");
  });
});

describe("negated maintenance-positive phrases do not count", () => {
  it.each([
    "This project is no longer actively maintained.",
    "It is not actively maintained.",
    "It isn't well maintained.",
    "It isn\u2019t well-maintained.",
    "It is not still supported.",
    "It was never well maintained.",
    "It is not\nstill maintained.",
    "NO LONGER STILL MAINTAINED.",
  ])("%j does not suppress 'superseded by'", (negated) => {
    expect(detectReadmeSignal(`# widget\n\nSuperseded by v2. ${negated}`)).toBe("moved");
    expect(detectReadmeSignal(`# widget\n\n${negated} Superseded by v2.`)).toBe("moved");
  });

  it("only looks at the same sentence", () => {
    expect(detectReadmeSignal("Superseded by v2. It is not finished. Still maintained.")).toBe("none");
    expect(detectReadmeSignal("Superseded by v2. We are not sure!\nStill maintained.")).toBe("none");
  });

  it("only looks at the 25 characters before the phrase", () => {
    const far = "It is not true, as some people around the world claim, that it is still maintained.";
    expect(detectReadmeSignal(`Superseded by v2. ${far}`)).toBe("none");
  });

  it("does not add 'no longer actively maintained' to the deprecated phrases", () => {
    expect(detectReadmeSignal("This project is no longer actively maintained.")).toBe("none");
  });
});

describe("other signals are unchanged", () => {
  it.each(["Moved to https://github.com/acme/next.", "The project has moved to GitLab.", "Renamed to widget-ng."])(
    "%j is moved even when the project says it is still maintained",
    (strong) => {
      expect(detectReadmeSignal(`${strong} It is still maintained and well-maintained.`)).toBe("moved");
    },
  );

  it("keeps deprecated above moved, whatever else the README says", () => {
    // Was "Deprecated. Superseded ...": the bare word no longer counts (deprecated-signal-precision).
    expect(detectReadmeSignal("This project is deprecated. Superseded by v2. Still maintained.")).toBe("deprecated");
    expect(detectReadmeSignal("No longer maintained. Still supported by the community.")).toBe("deprecated");
  });

  it("does not let maintenance-positive phrases hide a seeking-maintainer README", () => {
    expect(detectReadmeSignal("Looking for maintainers. Still maintained.")).toBe("seeking-maintainer");
  });

  it("ignores positive phrases inside code and after the first 2,000 characters", () => {
    expect(detectReadmeSignal("Superseded by v2.\n```\nstill maintained\n```")).toBe("moved");
    expect(detectReadmeSignal("Superseded by v2. `well-maintained`")).toBe("moved");
    expect(detectReadmeSignal(`Superseded by v2. ${"A widget library. ".repeat(200)} Still maintained.`)).toBe("moved");
    expect(README_SCAN_LIMIT).toBe(2000);
  });
});

describe("readmeMovedTo only follows move phrases that count", () => {
  it("ignores a suppressed weak phrase", () => {
    expect(readmeMovedTo("Superseded by https://github.com/acme/new. Still maintained.", self)).toBeNull();
  });

  it("uses a weak phrase that is not suppressed", () => {
    expect(readmeMovedTo("Superseded by https://github.com/acme/new.", self)).toEqual({ owner: "acme", repo: "new" });
    expect(readmeMovedTo("Superseded by https://github.com/acme/new. No longer actively maintained.", self)).toEqual({
      owner: "acme",
      repo: "new",
    });
  });

  it("skips a suppressed weak phrase and takes the strong one after it", () => {
    const text = "Superseded by https://github.com/a/weak. Still maintained. Moved to https://github.com/b/strong.";
    expect(readmeMovedTo(text, self)).toEqual({ owner: "b", repo: "strong" });
  });
});

// --- properties ---

const SAFE_WORDS = ["the", "widget", "parser", "fast", "small", "library", "for", "json", "tool", "with", "tests"];
const prose = fc
  .array(fc.constantFrom(...SAFE_WORDS), { minLength: 1, maxLength: 40 })
  .map((words) => `${words.join(" ")}.`);

const weakPhrase = fc.constantFrom("superseded by", "replaced by", "use got instead", "use the fast parser instead", "use a b c instead");
const strongPhrase = fc.constantFrom("moved to", "has moved", "renamed to");
const positivePhrase = fc.constantFrom("still maintained", "well-maintained", "well maintained", "actively maintained", "still supported");
const negation = fc.constantFrom("not", "is not", "no longer", "is no longer", "never", "was never", "isn't", "aren't", "isn\u2019t");
const casing = fc.constantFrom((s: string) => s, (s: string) => s.toUpperCase(), (s: string) => s[0]!.toUpperCase() + s.slice(1));

/** Puts the two sentences in either order, with prose around and between them. */
const arranged = (a: fc.Arbitrary<string>, b: fc.Arbitrary<string>) =>
  fc.tuple(prose, a, prose, b, prose, fc.boolean()).map(([p1, x, p2, y, p3, swap]) => (swap ? `${p1}\n\n${y}\n\n${p2}\n\n${x}\n\n${p3}` : `${p1}\n\n${x}\n\n${p2}\n\n${y}\n\n${p3}`));

describe("properties", () => {
  it("P1: with a positive phrase present, superseded by, replaced by, and use X instead never produce a signal", () => {
    fc.assert(
      fc.property(arranged(fc.tuple(weakPhrase, casing).map(([p, c]) => `${c(p)}.`), fc.tuple(positivePhrase, casing).map(([p, c]) => `It is ${c(p)}.`)), (text) => {
        expect(detectReadmeSignal(text)).toBe("none");
      }),
    );
  });

  it("P4: a negated positive phrase never suppresses a weak move phrase", () => {
    fc.assert(
      fc.property(
        arranged(
          fc.tuple(weakPhrase, casing).map(([p, c]) => `${c(p)}.`),
          fc.tuple(negation, positivePhrase).map(([n, p]) => `It ${n} ${p}.`),
        ),
        (text) => {
          expect(detectReadmeSignal(text)).toBe("moved");
        },
      ),
    );
  });

  it("P5: a strong move phrase gives moved whatever positive phrases are present", () => {
    fc.assert(
      fc.property(
        arranged(
          fc.tuple(strongPhrase, casing).map(([p, c]) => `${c(p)} somewhere new.`),
          fc.tuple(positivePhrase, casing).map(([p, c]) => `It is ${c(p)}.`),
        ),
        (text) => {
          expect(detectReadmeSignal(text)).toBe("moved");
        },
      ),
    );
  });
});
