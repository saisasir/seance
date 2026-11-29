import { describe, expect, it } from "vitest";
import { reportAutopsy, vitalsFixture } from "../../test/fixtures";
import { EXAMPLE_GRAVES } from "./examples";
import { repoKey } from "./repoUrl";
import {
  notGeneratedSchema,
  parseSavedReport,
  RAW_SAMPLE_FILES,
  sampleFileName,
  SAMPLE_KEYS,
  savedExampleReports,
  savedReportFileSchema,
} from "./sampleReports";

describe("saved example reports", () => {
  it("has a file for every example grave, and no others", () => {
    expect([...SAMPLE_KEYS].sort()).toEqual(EXAMPLE_GRAVES.map(repoKey).sort());
    expect(EXAMPLE_GRAVES.map(sampleFileName)).toEqual(["atom__atom.json", "ariya__phantomjs.json", "douglascrockford__JSON-js.json"]);
  });

  it.each(Object.entries(RAW_SAMPLE_FILES))("%s is either not generated yet or a valid saved report", (key, raw) => {
    const generated = savedReportFileSchema.safeParse(raw);
    if (generated.success) {
      const { vitals } = generated.data.report;
      expect([repoKey(vitals), vitals.renamedFrom?.toLowerCase()]).toContain(key);
    } else {
      expect(notGeneratedSchema.safeParse(raw).success).toBe(true);
    }
  });

  it("serves nothing for a file that is not generated yet", () => {
    for (const key of SAMPLE_KEYS) {
      if (notGeneratedSchema.safeParse(RAW_SAMPLE_FILES[key]).success) expect(savedExampleReports.get(key)).toBeNull();
    }
    expect(savedExampleReports.get("someone/else")).toBeNull();
  });

  it("marks a valid file with the time it was saved", () => {
    // aiAvailable is new in signal-depth. A saved example must have the coroner's notes.
    const report = { vitals: vitalsFixture(), autopsy: reportAutopsy(), aiAvailable: true };
    expect(parseSavedReport({ savedAt: "2026-11-28T10:00:00Z", report })).toEqual({
      ...report,
      savedExample: { savedAt: "2026-11-28T10:00:00Z" },
    });
  });

  it("refuses a saved report without the coroner's notes", () => {
    const report = { vitals: vitalsFixture(), autopsy: null, aiAvailable: false };
    expect(parseSavedReport({ savedAt: "2026-11-28T10:00:00Z", report })).toBeNull();
  });

  it("refuses an invalid file instead of serving it", () => {
    expect(parseSavedReport({ savedAt: "yesterday", report: {} })).toBeNull();
    expect(parseSavedReport({ notGenerated: true })).toBeNull();
    expect(parseSavedReport(null)).toBeNull();
  });
});
