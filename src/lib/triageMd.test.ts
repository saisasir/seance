import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { doneEvent, row } from "../../test/checkupFixtures";
import type { CheckupRow } from "./checkup";
import { ALLOWED_LINK_HOSTS, buildTriageMd, mdText } from "./triageMd";

// .kiro/specs/dependency-checkup, Requirement 5 and property P11.
const now = new Date("2026-12-02T20:00:00Z");
const build = (rows: CheckupRow[], over: { skipped?: number; done?: boolean } = {}) =>
  buildTriageMd({ rows, skipped: over.skipped ?? 0, done: over.done === false ? null : (doneEvent(rows) as never), now });

describe("TRIAGE.md", () => {
  it("has a summary, a table, details, and links built by code", () => {
    const md = build([
      row({ name: "left-pad", class: "Critical", recommendation: "Migrate", advisoryIds: ["GHSA-aaaa-bbbb-cccc"], sourceRepo: "acme/left-pad" }),
      row({ name: "@s/n", class: "Unknown", recommendation: null }),
    ]);
    expect(md).toContain("# TRIAGE.md");
    expect(md).toContain("- Critical: 1");
    expect(md).toContain("- Unknown: 1");
    expect(md).toContain("| `left-pad` |");
    expect(md).toContain("[npm](https://www.npmjs.com/package/left-pad)");
    expect(md).toContain("[deps.dev](https://deps.dev/npm/left-pad)");
    expect(md).toContain("(https://github.com/acme/left-pad)");
    expect(md).toContain("(https://osv.dev/vulnerability/GHSA-aaaa-bbbb-cccc)");
    expect(md).toContain("Unknown means Séance could not tell. It does not mean safe.");
    expect(md).toContain("Deep check: not deep-checked");
  });
  it("says so when the scan did not finish, and when the budget or the cap was reached", () => {
    expect(build([row()], { done: false })).toContain("The scan did not finish. This list is partial.");
    const rows = [row()];
    const md = buildTriageMd({ rows, skipped: 12, done: doneEvent(rows, { budgetReached: true, timedOut: 3 }) as never, now });
    expect(md).toContain("12 packages beyond the first 150 were not checked.");
    expect(md).toContain("GitHub call budget");
    expect(md).toContain("3 packages were not checked because the scan ran out of time.");
  });
  it("keeps host-like names that are real packages", () => {
    expect(build([row({ name: "socket.io" })])).toContain("`socket.io`");
  });
  it("keeps our own source names in reasons", () => {
    expect(mdText("deps.dev does not know this package.")).toContain("deps.dev does not know");
  });
  it("removes links and HTML from reasons", () => {
    const out = mdText("see <img src=x onerror=1> https://evil.example/x [click](javascript:alert(1)) www.evil.com evil.com/x");
    expect(out).not.toMatch(/https?:/);
    expect(out).not.toContain("<");
    expect(out).not.toContain("](");
    expect(out).not.toContain("evil.com");
  });
  it("shows a bad name as omitted, never as text", () => {
    const md = build([row({ name: "[x](https://evil.example)" })]);
    expect(md).not.toContain("evil.example");
    expect(md).toContain("name omitted");
  });
  it("P11: whatever the inputs hold, every link is on an allowed host and no HTML survives", () => {
    const hostile = fc.oneof(
      fc.string({ maxLength: 80 }),
      fc.constantFrom("<script>alert(1)</script>", "https://evil.example/a", "[a](http://evil.example)", "javascript:alert(1)", "![i](https://evil.example/i.png)", "//evil.example", "www.evil.example", "<https://evil.example>", "a@evil.example"),
    );
    const arbRow = fc
      .record({ name: hostile, requested: hostile, reasons: fc.array(hostile, { minLength: 1, maxLength: 5 }), sourceRepo: fc.option(hostile, { nil: null }), advisoryIds: fc.array(hostile, { maxLength: 3 }), installed: fc.option(hostile, { nil: null }) })
      .map((o) => row({ ...o, evidence: [] }));
    fc.assert(
      fc.property(fc.array(arbRow, { minLength: 1, maxLength: 5 }), (rows) => {
        const md = build(rows);
        expect(md).not.toMatch(/<(?!\/?$)[a-zA-Z!/]/);
        for (const url of md.match(/(?:https?|ftp|file|javascript|data):[^\s)>\]]*/gi) ?? []) {
          const host = /^https:\/\/([^/]+)\//.exec(url)?.[1];
          expect(ALLOWED_LINK_HOSTS as readonly string[], url).toContain(host);
        }
        // A valid registry name that looks like a host ("www.evil.example") is legitimate: it sits in a code span and in a registry URL.
        // Text fields (reasons, the requested spec) must hold no host from the hostile list at all.
        const textOnly = md.replace(/`[^`\n]*`/g, "").split("\n").filter((l) => !l.startsWith("|") && !l.startsWith("###") && !l.includes("](")).join("\n");
        // Nothing a renderer would follow: no scheme, no "www.", no "//host", no e-mail address, no link syntax.
        expect(textOnly).not.toMatch(/:\/\/|\bwww\.|\/\/[a-z]|@|\]\(|<[a-z!/]/i);
      }),
      { numRuns: 300 },
    );
  });
});

describe("mdText: protocol-relative shapes", () => {
  it("breaks a // that is followed by a letter or digit (found by a property run, seed 360801835)", () => {
    expect(mdText("//A")).not.toMatch(/\/\/[a-z0-9]/i);
    expect(mdText("see //host/x and //1")).not.toMatch(/\/\/[a-z0-9]/i);
  });
  it("leaves ordinary version specs readable", () => {
    expect(mdText("^1.2.3")).toBe("^1.2.3");
  });
});