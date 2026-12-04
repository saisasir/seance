import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validAutopsy } from "../../test/fixtures";
import { neutralizeAutopsyDates } from "./autopsyChecks";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

describe("neutralizeAutopsyDates", () => {
  it("removes a written date that code never read from GitHub, as in the atom report", () => {
    const a = validAutopsy({
      causeOfDeath: "Development was sunset, and the repository was archived on December 15, 2022.",
    });
    const out = neutralizeAutopsyDates(a, ["2022-11-22"]);
    expect(out.causeOfDeath).toBe("Development was sunset, and the repository was archived on unknown.");
    expect(out.causeOfDeath).not.toContain("2022");
  });

  it("keeps an allowed GitHub date written in ISO form", () => {
    const a = validAutopsy({ evidence: ["Last real commit date: 2022-11-22."] });
    expect(neutralizeAutopsyDates(a, ["2022-11-22"]).evidence).toEqual(["Last real commit date: 2022-11-22."]);
  });

  it("turns an ISO date that is not in the allowed list into unknown", () => {
    const a = validAutopsy({ evidence: ["Archived on 2023-03-03."] });
    expect(neutralizeAutopsyDates(a, ["2022-11-22"]).evidence).toEqual(["Archived on unknown."]);
  });

  it("cleans every free-text field, including the alternatives' one-liners", () => {
    const a = validAutopsy({
      whatItWasMeantToDo: "Built in March 2015.",
      whatBrokeIt: ["Stopped on 3 March 2021."],
      resurrectionSteps: ["Fork the repository, then pin the 2019-08-01 release."],
      modernAlternatives: [{ name: "Zed", oneLiner: "Faster since Jan 2024." }],
    });
    const out = neutralizeAutopsyDates(a, []);
    expect(out.whatItWasMeantToDo).toBe("Built in unknown.");
    expect(out.whatBrokeIt).toEqual(["Stopped on unknown."]);
    expect(out.resurrectionSteps).toEqual(["Fork the repository, then pin the unknown release."]);
    expect(out.modernAlternatives.map((x) => x.oneLiner)).toEqual(["Faster since unknown."]);
  });

  it("does not change the time of death date, which checkTimeOfDeath owns", () => {
    const a = validAutopsy({ timeOfDeath: { date: "2022-11-22", reason: "The last human commit." } });
    expect(neutralizeAutopsyDates(a, []).timeOfDeath.date).toBe("2022-11-22");
  });

  it("leaves text without dates exactly as it was", () => {
    const a = validAutopsy({ causeOfDeath: "The maintainers stopped and the project was archived." });
    expect(neutralizeAutopsyDates(a, []).causeOfDeath).toBe(a.causeOfDeath);
  });

  it("removes any written month, day and year that is not allowed, whatever the values", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 2000, max: 2030 }),
        (m, d, y) => {
          const written = `${MONTHS[m]} ${d}, ${y}`;
          const a = validAutopsy({ causeOfDeath: `The repository was archived on ${written}.` });
          const out = neutralizeAutopsyDates(a, []).causeOfDeath;
          expect(out).not.toContain(String(y));
        },
      ),
    );
  });
});
