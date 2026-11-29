import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validAutopsy, vitalsFixture } from "../../test/fixtures";
import {
  allowedDeathDates,
  applyStatusRules,
  checkTimeOfDeath,
  isoDay,
  NOTHING_BROKEN,
  UNVERIFIED_DATE_EVIDENCE,
  UNVERIFIED_DATE_REASON,
} from "./autopsyChecks";

describe("allowedDeathDates", () => {
  it("uses the UTC day of the last human commit and the last push", () => {
    const v = vitalsFixture();
    expect(allowedDeathDates(v)).toEqual(["2026-06-05"]);
    const shifted = { ...v, lastRealCommitDate: "2023-01-03T23:30:00-05:00", metadata: { ...v.metadata, pushedAt: "2023-01-10T00:00:00Z" } };
    expect(allowedDeathDates(shifted)).toEqual(["2023-01-04", "2023-01-10"]);
  });

  it("is empty when neither date is known", () => {
    const v = vitalsFixture();
    expect(allowedDeathDates({ ...v, lastRealCommitDate: null, metadata: { ...v.metadata, pushedAt: null } })).toEqual([]);
  });

  it("reads days", () => {
    expect(isoDay("2023-05-10T23:28:13Z")).toBe("2023-05-10");
    expect(isoDay(null)).toBeNull();
    expect(isoDay("not a date")).toBeNull();
  });
});

describe("checkTimeOfDeath", () => {
  const allowed = ["2023-05-10", "2023-06-01"];

  it("keeps an allowed date and leaves everything else alone", () => {
    const a = validAutopsy({ timeOfDeath: { date: "2023-05-10", reason: "The last human commit." } });
    expect(checkTimeOfDeath(a, allowed)).toBe(a);
  });

  it("keeps unknown as it is", () => {
    const a = validAutopsy({ timeOfDeath: { date: "unknown", reason: "No dates." } });
    expect(checkTimeOfDeath(a, allowed)).toBe(a);
  });

  it("replaces a made-up date with unknown, a fixed reason, and an evidence note, never repeating it", () => {
    const a = validAutopsy({ timeOfDeath: { date: "2019-04-01", reason: "The maintainer quit on 2019-04-01." } });
    const checked = checkTimeOfDeath(a, allowed);
    expect(checked.timeOfDeath).toEqual({ date: "unknown", reason: UNVERIFIED_DATE_REASON });
    expect(checked.evidence).toEqual([...a.evidence, UNVERIFIED_DATE_EVIDENCE]);
    expect(JSON.stringify(checked.timeOfDeath) + checked.evidence.at(-1)).not.toContain("2019-04-01");
  });
});

describe("applyStatusRules", () => {
  // applyStatusRules takes the vital signs now, not only the status (deprecated-signal-precision).
  const v = vitalsFixture();

  it("says nothing is broken for a complete project, whatever the analyst wrote", () => {
    const a = validAutopsy({ whatBrokeIt: ["An invented problem", "Another one"] });
    expect(applyStatusRules(a, { ...v, status: "complete" }).whatBrokeIt).toEqual([NOTHING_BROKEN]);
  });

  it("leaves dead projects alone, and alive projects whose problems the vital signs back", () => {
    const a = validAutopsy();
    expect(applyStatusRules(a, { ...v, status: "dead" })).toBe(a);
    // Was validAutopsy() as is. Its "Few commits in recent years" cites no number, so an alive report now
    // replaces it. See autopsyChecks.alive.test.ts for that case.
    const backed = validAutopsy({ whatBrokeIt: ["6 open issues", "No reply on 25% of the 4 most recent issues"] });
    expect(applyStatusRules(backed, { ...v, status: "alive" })).toBe(backed);
  });
});

describe("P7: a time of death that is not in the data is always replaced", () => {
  const day = fc
    .date({ min: new Date("1990-01-01T00:00:00Z"), max: new Date("2100-12-31T00:00:00Z"), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10));

  /** Near misses (same year or month, a few days off) are the dates a model is most likely to invent. */
  const nearMiss = (base: string, days: number) => new Date(Date.parse(`${base}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  const proposal = (allowed: string[]) =>
    fc.oneof(
      fc.constant("unknown"),
      day,
      allowed.length > 0 ? fc.constantFrom(...allowed) : day,
      allowed.length > 0 ? fc.tuple(fc.constantFrom(...allowed), fc.integer({ min: -400, max: 400 })).map(([b, d]) => nearMiss(b, d)) : day,
    );

  it("ends with an allowed date or unknown, and unknown whenever the date was not allowed", () => {
    const cases = fc.array(day, { maxLength: 3 }).chain((allowed) => fc.tuple(fc.constant(allowed), proposal(allowed)));
    fc.assert(
      fc.property(cases, ([allowed, proposed]) => {
        const checked = checkTimeOfDeath(validAutopsy({ timeOfDeath: { date: proposed, reason: `Died on ${proposed}.` } }), allowed);
        const outcome = checked.timeOfDeath.date;

        expect(outcome === "unknown" || allowed.includes(outcome)).toBe(true);
        if (proposed !== "unknown" && !allowed.includes(proposed)) {
          expect(outcome).toBe("unknown");
          expect(checked.timeOfDeath.reason).not.toContain(proposed);
          expect(checked.evidence.at(-1)).toBe(UNVERIFIED_DATE_EVIDENCE);
        } else {
          expect(outcome).toBe(proposed);
        }
      }),
    );
  });
});
