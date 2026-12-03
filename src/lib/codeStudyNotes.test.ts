import { describe, expect, it } from "vitest";
import { studyFixture } from "../../test/codeStudyFixtures";

describe("the report says what it did not do (task 35)", () => {
  it("says nothing in the repository was run, and that file text is plain", () => {
    const { report } = studyFixture();
    expect(report.notes.join(" ")).toContain("Nothing in the repository was run");
  });

  it("says the symbol list is approximate when symbols are listed", () => {
    const { report } = studyFixture();
    expect(report.symbols.length).toBeGreaterThan(0);
    expect(report.notes.join(" ")).toContain("approximate");
  });
});