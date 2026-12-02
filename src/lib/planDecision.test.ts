import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RECOMMENDATIONS } from "./communityFixes";
import { allowedVerdicts, VERDICTS } from "./planDecision";
import { STATUSES } from "./status";

const kinds = fc.constantFrom(...RECOMMENDATIONS, null);
const statuses = fc.constantFrom(...STATUSES);

describe("allowedVerdicts", () => {
  it("allows only go for an alive project, whatever the recommendation says", () => {
    expect(allowedVerdicts("alive", "continue")).toEqual(["go"]);
    expect(allowedVerdicts("alive", null)).toEqual(["go"]);
    expect(allowedVerdicts("alive", "none")).toEqual(["go"]);
  });

  it("follows the recommendation for a dead project", () => {
    expect(allowedVerdicts("dead", "adopt-fork")).toEqual(["fork"]);
    expect(allowedVerdicts("dead", "review-pulls")).toEqual(["go", "fork"]);
    expect(allowedVerdicts("dead", "reuse-contribution")).toEqual(["fork", "replace"]);
  });

  it("allows every verdict for a dead project when the code has no recommendation", () => {
    for (const kind of ["none", "unknown", null] as const) expect(allowedVerdicts("dead", kind)).toEqual([...VERDICTS]);
  });

  it("never offers do-not-revive for a finished project", () => {
    expect(allowedVerdicts("complete", null)).toEqual(["go", "fork", "replace"]);
    expect(allowedVerdicts("complete", "none")).not.toContain("do-not-revive");
  });

  it("P6: is never empty, even for a combination recommend() never produces", () => {
    fc.assert(
      fc.property(statuses, kinds, (status, kind) => {
        expect(allowedVerdicts(status, kind).length).toBeGreaterThan(0);
      }),
    );
  });

  it("P6: continue allows only go, and adopt-fork allows only fork, for any non-alive status", () => {
    fc.assert(
      fc.property(statuses, (status) => {
        expect(allowedVerdicts(status, "continue")).toEqual(["go"]);
        if (status !== "alive") expect(allowedVerdicts(status, "adopt-fork")).toEqual(["fork"]);
      }),
    );
  });

  it("P6: only known verdicts, each once", () => {
    fc.assert(
      fc.property(statuses, kinds, (status, kind) => {
        const v = allowedVerdicts(status, kind);
        expect(new Set(v).size).toBe(v.length);
        for (const x of v) expect(VERDICTS).toContain(x);
      }),
    );
  });
});
