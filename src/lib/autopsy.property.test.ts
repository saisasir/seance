import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { autopsySchema, type Autopsy } from "./autopsy";

// Any Unicode code point, so the test covers escapes, emoji, and lone surrogates in JSON.
const text = (max: number) =>
  fc.string({ unit: "binary", minLength: 1, maxLength: Math.floor(max / 2) }).filter((s) => s.trim().length > 0);

const date = fc.oneof(
  fc.constant("unknown"),
  fc
    .date({ min: new Date("1970-01-01T00:00:00Z"), max: new Date("2100-12-31T00:00:00Z"), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10)),
);

const step = fc
  .tuple(fc.constantFrom("Update", "Add", "Replace", "Écrire", "Migrate"), text(150))
  .map(([verb, rest]) => `${verb} ${rest}`);

const autopsy: fc.Arbitrary<Autopsy> = fc.record({
  causeOfDeath: text(600),
  timeOfDeath: fc.record({ date, reason: text(300) }),
  whatItWasMeantToDo: text(500),
  whatBrokeIt: fc.array(text(160), { minLength: 2, maxLength: 5 }),
  resurrectionSteps: fc.array(step, { minLength: 3, maxLength: 6 }),
  modernAlternatives: fc.array(fc.record({ name: text(80), oneLiner: text(160) }), { maxLength: 3 }),
  confidence: fc.constantFrom("high", "medium", "low"),
  evidence: fc.array(text(200), { minLength: 1, maxLength: 10 }),
});

describe("P1: Autopsy JSON round-trip", () => {
  it("any schema-valid autopsy survives JSON.stringify and JSON.parse unchanged", () => {
    fc.assert(
      fc.property(autopsy, (candidate) => {
        const parsed = autopsySchema.parse(candidate);
        const roundTripped: unknown = JSON.parse(JSON.stringify(parsed));
        expect(roundTripped).toEqual(parsed);
        expect(autopsySchema.parse(roundTripped)).toEqual(parsed);
      }),
    );
  });
});
