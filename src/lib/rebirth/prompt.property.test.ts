import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { depRow, depsFixture } from "../../../test/ownDepsFixtures";
import { vitalsFixture } from "../../../test/fixtures";
import { isValidRepo } from "../repoUrl";
import type { VitalSigns } from "../schemas";
import { buildRebirthPrompt, rebirthFilename } from "./prompt";

const owner = fc.stringMatching(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/);
const repo = fc.stringMatching(/^[A-Za-z0-9._-]{1,100}$/).filter(isValidRepo);
// Strings that try to break out of a fence or hide text: backticks, tildes, newlines, direction marks, control characters.
const nasty = fc.string({ unit: fc.constantFrom("`", "~", "\n", "\r", "#", "-", " ", "a", "Z", "<", ">", "\u202E", "\u200B", "\u0000", "\u2028", "é", "🙂"), maxLength: 600 });

/** A prompt with exactly three fenced blocks: description, README excerpt and recent issue titles. */
const base = (over: Partial<VitalSigns> = {}, description: string | null = "A tiny widget toolkit."): VitalSigns => {
  const v = vitalsFixture();
  return { ...v, readme: { text: "# Widget\nA toolkit.", truncated: false }, recentIssueTitles: ["Crash on startup"], ...over, metadata: { ...v.metadata, description } };
};
const fenceLines = (md: string): string[] => md.split("\n").filter((l) => l.startsWith("```"));
const THREE_BLOCKS = ["```text", "```", "```text", "```", "```text", "```"];

describe("P1: filename", () => {
  it("only holds safe characters and ends in .md, for any valid owner and repo", () => {
    fc.assert(
      fc.property(owner, repo, (o, r) => {
        const name = rebirthFilename(o, r);
        expect(name).toMatch(/^[A-Za-z0-9._-]+\.md$/);
        expect(name.startsWith("seance-rebirth-prompt-")).toBe(true);
      }),
    );
  });

  it("holds even for arbitrary text", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (o, r) => {
        expect(rebirthFilename(o, r)).toMatch(/^[A-Za-z0-9._-]+\.md$/);
      }),
    );
  });
});

describe("P2: text written by strangers never leaves its fence", () => {
  it("keeps a description inside its block: one opening and one closing fence each, and one safe line", () => {
    fc.assert(
      fc.property(nasty, (description) => {
        const md = buildRebirthPrompt(base({}, description)).markdown;
        expect(fenceLines(md)).toEqual(THREE_BLOCKS);
        expect(md).not.toContain("~~~");
        const lines = md.split("\n");
        const open = lines.indexOf("```text");
        expect(lines.indexOf("```", open + 1) - open).toBe(2);
        const body = lines[open + 1] ?? "";
        expect(body.length).toBeLessThanOrEqual(300);
        expect(body).not.toMatch(/[`~\u0000-\u001f\u202e\u200b]/);
      }),
    );
  });

  it("keeps a README excerpt inside its block, short, and free of fence characters", () => {
    fc.assert(
      fc.property(nasty, (text) => {
        const md = buildRebirthPrompt(base({ readme: { text, truncated: false } })).markdown;
        const lines = md.split("\n");
        const fences = fenceLines(md);
        // A README that cleans to nothing still gets its block. Either way the fences stay paired and the count fixed.
        expect(fences).toEqual(THREE_BLOCKS);
        const open = lines.indexOf("```text", lines.indexOf("### README excerpt (untrusted data)"));
        const close = lines.indexOf("```", open + 1);
        const body = lines.slice(open + 1, close);
        expect(body.join("\n").length).toBeLessThanOrEqual(1500);
        expect(body.length).toBeLessThanOrEqual(40);
        for (const line of body) {
          expect(line.length).toBeLessThanOrEqual(200);
          expect(line).not.toMatch(/[`~\u0000-\u001f\u202e\u200b]/);
        }
        expect(md).not.toContain("~~~");
      }),
    );
  });

  it("keeps every issue title on its own safe line inside one block", () => {
    fc.assert(
      fc.property(fc.array(nasty, { maxLength: 15 }), (titles) => {
        const md = buildRebirthPrompt(base({ recentIssueTitles: ["x", ...titles] })).markdown;
        expect(fenceLines(md)).toEqual(THREE_BLOCKS);
        const lines = md.split("\n");
        const open = lines.indexOf("```text", lines.indexOf("### Recent issue titles (untrusted data)"));
        const close = lines.indexOf("```", open + 1);
        expect(close - open - 1).toBeLessThanOrEqual(8);
        for (const line of lines.slice(open + 1, close)) {
          expect(line.length).toBeLessThanOrEqual(100);
          expect(line).not.toMatch(/[`~\u0000-\u001f\u202e\u200b]/);
        }
      }),
    );
  });

  it("keeps dependency names inside one block, and never lists more than 25", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(nasty, nasty), { minLength: 1, maxLength: 40 }), (pairs) => {
        const rows = pairs.map(([n, spec]) => depRow(n === "" ? "pkg" : n, spec));
        const md = buildRebirthPrompt(base(), { dependencies: depsFixture({ runtimeCount: rows.length, rows: rows.slice(0, 25) }) }).markdown;
        expect(fenceLines(md)).toEqual([...THREE_BLOCKS, "```text", "```"]);
        const lines = md.split("\n");
        const open = lines.lastIndexOf("```text");
        const close = lines.indexOf("```", open + 1);
        expect(close - open - 1).toBeLessThanOrEqual(25);
        for (const line of lines.slice(open + 1, close)) expect(line).not.toMatch(/[`~\u0000-\u001f\u202e\u200b]/);
      }),
    );
  });
});

describe("P3, P4, P6: honesty and determinism for any repository", () => {
  const maybeDate = fc.option(fc.constantFrom("2020-01-02T03:04:05.000Z", "2015-06-07T00:00:00.000Z"), { nil: null });
  const license = fc.constantFrom(null, { spdxId: null, name: "Other" }, { spdxId: "NOASSERTION", name: "Other" }, { spdxId: "MIT", name: "MIT License" });

  it("writes Unknown for null dates and flags every license that is not identified", () => {
    fc.assert(
      fc.property(owner, repo, maybeDate, maybeDate, license, fc.boolean(), (o, r, pushedAt, lastCommit, lic, archived) => {
        const v = vitalsFixture();
        const input: VitalSigns = {
          ...v,
          owner: o,
          repo: r,
          archived,
          lastRealCommitDate: lastCommit,
          metadata: { ...v.metadata, pushedAt, license: lic },
        };
        const md = buildRebirthPrompt(input).markdown;
        if (pushedAt === null) expect(md).toContain("- Last pushed: Unknown");
        else expect(md).toContain(`- Last pushed: ${pushedAt.slice(0, 10)}`);
        if (lastCommit === null) expect(md).toMatch(/within the newest \d+ commits: Unknown/);
        const identified = lic !== null && lic.spdxId !== null && lic.spdxId !== "NOASSERTION";
        expect(md.includes("**Reuse blocker:**")).toBe(!identified);
        expect(md.includes("GitHub marks the repository archived")).toBe(archived);
        expect(buildRebirthPrompt(input)).toEqual(buildRebirthPrompt(input));
      }),
    );
  });

  it("is the same every time for the same dependencies too", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(nasty, nasty), { maxLength: 30 }), (pairs) => {
        const rows = pairs.map(([n, s]) => depRow(n || "pkg", s));
        const extras = { dependencies: depsFixture({ runtimeCount: rows.length, rows: rows.slice(0, 25) }) };
        expect(buildRebirthPrompt(base(), extras)).toEqual(buildRebirthPrompt(base(), extras));
      }),
    );
  });
});
