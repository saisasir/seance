import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { reportFixture, vitalsOnlyReportFixture } from "../../test/fixtures";
import { buildReportJson, buildReportMd, EXPORT_VERSION, mdLine, NOT_INCLUDED } from "./reportExport";
import { reportSchema } from "./report";

const AT = "2026-12-02T12:00:00.000Z";

describe("buildReportMd", () => {
  it("holds the status, score, cause of death, evidence, next steps and the repository link", () => {
    const report = reportFixture();
    const md = buildReportMd(report, AT);
    expect(md).toContain(`# Autopsy report: ${report.vitals.owner}/${report.vitals.repo}`);
    expect(md).toContain(`${report.vitals.revival.score}/100`);
    expect(md).toContain("## Cause of death");
    expect(md).toContain("## Evidence");
    expect(md).toContain("## Next steps");
    expect(md).toContain(`(${report.vitals.url})`);
    expect(md).toContain(`Generated: ${AT}`);
  });

  it("says plainly that the later sections are not in the file", () => {
    expect(buildReportMd(reportFixture(), AT)).toContain("## Not in this file");
  });

  it("says the written autopsy is unavailable, with no invented text, when the AI step failed", () => {
    const md = buildReportMd(vitalsOnlyReportFixture(), AT);
    expect(md).toContain("The written autopsy is unavailable");
    expect(md).not.toContain("## Cause of death");
  });

  it("calls the score a health score for a complete project", () => {
    expect(buildReportMd(reportFixture({ status: "complete" }), AT)).toContain("Health score:");
  });

  it("shows a missing push date and licence as unknown", () => {
    const base = reportFixture();
    const report = { ...base, vitals: { ...base.vitals, metadata: { ...base.vitals.metadata, pushedAt: null, license: null } } };
    const md = buildReportMd(report, AT);
    expect(md).toContain("Last push: unknown");
    expect(md).toContain("Licence: unknown");
  });

  it("links an alternative only when it is verified and a github.com repository", () => {
    const base = reportFixture();
    const autopsy = {
      ...base.autopsy!,
      modernAlternatives: [
        { name: "good", oneLiner: "A verified one.", verified: true, url: "https://github.com/acme/good" },
        { name: "unverified", oneLiner: "Not checked.", verified: false, url: "https://github.com/acme/unverified" },
      ],
    };
    const md = buildReportMd({ ...base, autopsy }, AT);
    expect(md).toContain("[good](https://github.com/acme/good)");
    expect(md).not.toContain("acme/unverified");
    expect(md).toContain("not verified");
  });

  it("removes links and HTML that came from the report text", () => {
    const base = reportFixture();
    const autopsy = { ...base.autopsy!, causeOfDeath: "See https://evil.example/x and <script>alert(1)</script> @everyone [click](javascript:alert(1))" };
    const md = buildReportMd({ ...base, autopsy }, AT);
    expect(md).not.toContain("evil.example");
    expect(md).not.toContain("<script>");
    expect(md).not.toContain("](javascript:");
    expect(md).not.toMatch(/@everyone/);
  });
});

describe("mdLine properties", () => {
  it("P1: never leaves a raw link, tag, newline or mention for any text", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (s) => {
        const out = mdLine(s);
        return !/https?:\/\//i.test(out) && !out.includes("<") && !out.includes(">") && !out.includes("\n") && !/@[A-Za-z]/.test(out);
      }),
    );
  });
});

describe("buildReportJson", () => {
  it("is valid JSON with a version, a time and the report, and the report still passes its schema", () => {
    const report = reportFixture();
    const parsed = JSON.parse(buildReportJson(report, AT)) as { exportVersion: number; generatedAt: string; report: unknown };
    expect(parsed.exportVersion).toBe(EXPORT_VERSION);
    expect(parsed.generatedAt).toBe(AT);
    expect(reportSchema.safeParse(parsed.report).success).toBe(true);
  });
});

describe("what each file holds", () => {
  it("the Markdown has every section of the report, in a fixed order", () => {
    const md = buildReportMd(reportFixture(), AT);
    const order = ["## Status", "## Vital signs", "## Cause of death", "## What it was meant to do", "## What broke it", "## Evidence", "## Next steps", "## Alternatives", "## Not in this file"];
    const at = order.map((h) => md.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("both files say the later sections are not in them", () => {
    const report = reportFixture();
    expect(buildReportMd(report, AT)).toContain(NOT_INCLUDED);
    const json = JSON.parse(buildReportJson(report, AT)) as { notIncluded: string };
    expect(json.notIncluded).toBe(NOT_INCLUDED);
  });
  it("says no alternatives were suggested when there are none", () => {
    const base = reportFixture();
    const md = buildReportMd({ ...base, autopsy: { ...base.autopsy!, modernAlternatives: [] } }, AT);
    expect(md).toContain("No alternatives were suggested.");
  });
});