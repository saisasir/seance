import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validAutopsy, vitalsFixture } from "../../test/fixtures";
import { generateResurrectMd } from "./resurrect";

const vitals = vitalsFixture();
const CHECKLIST_LINE = /^- \[ \] /;

describe("generateResurrectMd", () => {
  it("renders the title, URL, score, and one checklist line per step", () => {
    const md = generateResurrectMd({ vitals, autopsy: validAutopsy(), repoUrl: "https://github.com/acme/widget" });
    expect(md).toBe(
      [
        "# Resurrecting acme/widget",
        "",
        "Repository: https://github.com/acme/widget",
        "",
        // Was 75/100. signal-depth's seven-part score gives the fixture 72.
        "Revival Score: 72/100 (Easy to revive)",
        "",
        "## Resurrection steps",
        "",
        "- [ ] Update the dependencies",
        "- [ ] Triage the open issues",
        "- [ ] Add a CI workflow",
        "",
      ].join("\n"),
    );
  });

  it("keeps a step with line breaks on one line and escapes HTML openers", () => {
    const autopsy = validAutopsy({ resurrectionSteps: ["Fix it\n- [ ] sneaky\r\nline", "Hide <!-- rest", "Ship"] });
    const lines = generateResurrectMd({ vitals, autopsy, repoUrl: "u" }).split("\n");
    expect(lines.filter((l) => CHECKLIST_LINE.test(l))).toEqual([
      "- [ ] Fix it - [ ] sneaky line",
      "- [ ] Hide &lt;!-- rest",
      "- [ ] Ship",
    ]);
  });
});

describe("P2: one checklist line per resurrection step", () => {
  const nasty = fc.constantFrom("\n", "\r\n", "\r", "\u2028", "- [ ] ", "\n- [ ] x", "  ", "<!--", "#");
  const anyText = fc
    .array(fc.oneof(fc.string({ unit: "binary", maxLength: 30 }), nasty), { maxLength: 8 })
    .map((p) => p.join(""));

  it("holds for any steps, repo URL, owner, and repo", () => {
    fc.assert(
      fc.property(fc.array(anyText, { maxLength: 12 }), anyText, anyText, anyText, (steps, repoUrl, owner, repo) => {
        const md = generateResurrectMd({
          vitals: { ...vitals, owner, repo },
          autopsy: validAutopsy({ resurrectionSteps: steps }),
          repoUrl,
        });
        const checklist = md.split(/\r\n|\r|\n/).filter((l) => CHECKLIST_LINE.test(l));
        expect(checklist).toHaveLength(steps.length);
      }),
    );
  });
});
