import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CLASS_RANK, triage, type AdvisoryFact, type DeepFacts, type PackageFacts } from "./triage";

// .kiro/specs/dependency-checkup, Requirement 2 and properties P1 to P4 and P6.
const clean: PackageFacts = {
  privateOrLocal: false,
  registry: "known",
  installedKnown: true,
  deprecatedInstalled: false,
  deprecatedLatest: false,
  advisoriesInstalled: { state: "none" },
  advisoriesLatest: { state: "none" },
  daysSinceLatestRelease: 30,
  maintainedScore: 7,
  sourceRepoKnown: true,
  sourceRepoVerified: true,
  deep: { state: "not-checked" },
};
const facts = (o: Partial<PackageFacts>): PackageFacts => ({ ...clean, ...o });
const done = (o: Partial<Extract<DeepFacts, { state: "done" }>> = {}): DeepFacts => ({
  state: "done",
  status: "alive",
  archived: false,
  singleContributor: false,
  activeFork: null,
  ...o,
});
const found = (severity: "critical" | "high" | "medium" | "low" | null = "high", count = 1): AdvisoryFact => ({ state: "found", count, severity });
const r = (o: Partial<PackageFacts>) => {
  const t = triage(facts(o));
  return [t.class, t.recommendation] as const;
};

describe("rules", () => {
  it("a private or local package is Unknown with no recommendation", () => {
    expect(r({ privateOrLocal: true })).toEqual(["Unknown", null]);
  });
  it("a deprecated installed version is Critical: Upgrade when the latest is fine, else Migrate", () => {
    expect(r({ deprecatedInstalled: true })).toEqual(["Critical", "Upgrade"]);
    expect(r({ deprecatedInstalled: true, deprecatedLatest: true })).toEqual(["Critical", "Migrate"]);
    expect(r({ deprecatedInstalled: true, deprecatedLatest: true, deep: done({ activeFork: true }) })).toEqual(["Critical", "Adopt Fork"]);
  });
  it("an archived source repository is Critical, whatever else is known", () => {
    expect(r({ deep: done({ archived: true }) })).toEqual(["Critical", "Migrate"]);
  });
  it("advisories on the installed version only: Upgrade, Critical for high severity and Watch otherwise", () => {
    expect(r({ advisoriesInstalled: found("high") })).toEqual(["Critical", "Upgrade"]);
    expect(r({ advisoriesInstalled: found("critical") })).toEqual(["Critical", "Upgrade"]);
    expect(r({ advisoriesInstalled: found("medium") })).toEqual(["Watch", "Upgrade"]);
    expect(r({ advisoriesInstalled: found("low") })).toEqual(["Watch", "Upgrade"]);
    expect(r({ advisoriesInstalled: found(null) })).toEqual(["Watch", "Upgrade"]);
  });
  it("advisories on both versions: Critical with Migrate, Monitor when alive, Adopt Fork when dead with a fork", () => {
    const both = { advisoriesInstalled: found("low"), advisoriesLatest: found("low") };
    expect(r(both)).toEqual(["Critical", "Migrate"]);
    expect(r({ ...both, deep: done({ status: "alive" }) })).toEqual(["Critical", "Monitor"]);
    expect(r({ ...both, deep: done({ status: "dead", activeFork: true }) })).toEqual(["Critical", "Adopt Fork"]);
  });
  it("when the installed version is unknown, the latest version's advisories are the ones that count", () => {
    expect(r({ installedKnown: false, advisoriesInstalled: found("low") })).toEqual(["Critical", "Migrate"]);
  });
  it("advisories on the latest version being unknown: no Upgrade is promised", () => {
    expect(r({ advisoriesInstalled: found("high"), advisoriesLatest: { state: "unknown" } })).toEqual(["Critical", "Monitor"]);
  });
  it("a dead repository is Critical: Adopt Fork with an active fork, else Migrate", () => {
    expect(r({ deep: done({ status: "dead" }) })).toEqual(["Critical", "Migrate"]);
    expect(r({ deep: done({ status: "dead", activeFork: true }) })).toEqual(["Critical", "Adopt Fork"]);
  });
  it("a complete repository with no advisories is Finished-Stable, even with an old release", () => {
    expect(r({ deep: done({ status: "complete" }), daysSinceLatestRelease: 3000 })).toEqual(["Finished-Stable", "Keep"]);
  });
  it("decay evidence or a single contributor is Watch with Monitor", () => {
    expect(r({ deep: done(), daysSinceLatestRelease: 800 })).toEqual(["Watch", "Monitor"]);
    expect(r({ deep: done(), maintainedScore: 0 })).toEqual(["Watch", "Monitor"]);
    expect(r({ deep: done({ singleContributor: true }) })).toEqual(["Watch", "Monitor"]);
  });
  it("alive with no concerns is Healthy with Keep", () => {
    expect(r({ deep: done() })).toEqual(["Healthy", "Keep"]);
  });
  it("not deep-checked: a recent release is Healthy, an older one Watch, an unknown date Unknown", () => {
    expect(r({})).toEqual(["Healthy", "Keep"]);
    expect(r({ daysSinceLatestRelease: 400 })).toEqual(["Watch", "Monitor"]);
    expect(r({ daysSinceLatestRelease: null })).toEqual(["Unknown", null]);
    expect(triage(facts({})).deepLabel).toBe("not deep-checked");
    expect(triage(facts({ sourceRepoKnown: false })).deepLabel).toBe("no source repository");
    expect(triage(facts({ deep: { state: "failed" } })).deepLabel).toBe("deep check failed");
  });
  it("a package the registry does not know, or whose data failed, is Unknown", () => {
    expect(r({ registry: "not-found" })).toEqual(["Unknown", null]);
    expect(r({ registry: "unavailable" })).toEqual(["Unknown", null]);
    expect(r({ advisoriesInstalled: { state: "unknown" } })).toEqual(["Unknown", null]);
    expect(r({ deprecatedInstalled: null })).toEqual(["Unknown", null]);
  });
  it("advisories unknown is not read as none, even for a finished or alive repository", () => {
    expect(r({ advisoriesInstalled: { state: "unknown" }, deep: done({ status: "complete" }) })).toEqual(["Unknown", null]);
    expect(r({ advisoriesInstalled: { state: "unknown" }, deep: done() })).toEqual(["Unknown", null]);
  });
  it("says in words when advisories are unknown and when none were found", () => {
    expect(triage(facts({ advisoriesInstalled: { state: "unknown" } })).reasons.join(" ")).toContain("are unknown: the OSV request failed");
    expect(triage(facts({})).reasons.join(" ")).toContain("No advisories found");
  });
  it("says when the installed version is unknown", () => {
    expect(triage(facts({ installedKnown: false })).reasons[0]).toBe("Installed version unknown, checked the latest version.");
  });
  it("a worse reason is never hidden by a milder one (low-severity advisory on a dead repository)", () => {
    expect(r({ advisoriesInstalled: found("low"), deep: done({ status: "dead" }) })).toEqual(["Critical", "Migrate"]);
  });
});

// ---- properties ----
const severity = fc.constantFrom("critical", "high", "medium", "low", null);
const advisory: fc.Arbitrary<AdvisoryFact> = fc.oneof(
  fc.constant<AdvisoryFact>({ state: "none" }),
  fc.constant<AdvisoryFact>({ state: "unknown" }),
  fc.record({ state: fc.constant("found" as const), count: fc.integer({ min: 1, max: 50 }), severity }),
);
const deep: fc.Arbitrary<DeepFacts> = fc.oneof(
  fc.constant<DeepFacts>({ state: "not-checked" }),
  fc.constant<DeepFacts>({ state: "failed" }),
  fc.record({
    state: fc.constant("done" as const),
    status: fc.constantFrom("alive", "complete", "dead"),
    archived: fc.boolean(),
    singleContributor: fc.option(fc.boolean(), { nil: null }),
    activeFork: fc.option(fc.boolean(), { nil: null }),
  }),
);
const arbFacts: fc.Arbitrary<PackageFacts> = fc.record({
  privateOrLocal: fc.boolean(),
  registry: fc.constantFrom("known", "not-found", "unavailable"),
  installedKnown: fc.boolean(),
  deprecatedInstalled: fc.option(fc.boolean(), { nil: null }),
  deprecatedLatest: fc.option(fc.boolean(), { nil: null }),
  advisoriesInstalled: advisory,
  advisoriesLatest: advisory,
  daysSinceLatestRelease: fc.option(fc.integer({ min: 0, max: 6000 }), { nil: null }),
  maintainedScore: fc.option(fc.integer({ min: 0, max: 10 }), { nil: null }),
  sourceRepoKnown: fc.boolean(),
    sourceRepoVerified: fc.boolean(),
  deep,
});

describe("properties", () => {
  it("P1: Unknown has no recommendation, and Healthy or Finished-Stable need complete clean data", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        const t = triage(f);
        if (t.class === "Unknown") expect(t.recommendation).toBeNull();
        else expect(t.recommendation).not.toBeNull();
        if (t.class === "Healthy" || t.class === "Finished-Stable") {
          expect(f.privateOrLocal).toBe(false);
          expect(f.registry).toBe("known");
          expect(f.deprecatedInstalled).toBe(false);
          expect(f.advisoriesInstalled).toEqual({ state: "none" });
          expect(t.recommendation).toBe("Keep");
        }
      }),
      { numRuns: 1000 },
    );
  });
  it("P2: replacing 'none' with 'unknown' never moves a result toward Healthy", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        const after = triage({ ...f, advisoriesInstalled: { state: "unknown" } });
        // Unknown data may turn a Watch into an Unknown (the verdict needs the data), but it can never turn anything into a clean verdict.
        expect(after.class).not.toBe("Healthy");
        expect(after.class).not.toBe("Finished-Stable");
      }),
      { numRuns: 1000 },
    );
  });
  it("P3: deprecated or archived is Critical", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        if (f.privateOrLocal) return;
        expect(triage({ ...f, deprecatedInstalled: true }).class).toBe("Critical");
        const d = f.deep.state === "done" ? f.deep : { state: "done" as const, status: "alive" as const, singleContributor: null, activeFork: null };
        expect(triage({ ...f, deep: { ...d, archived: true } }).class).toBe("Critical");
      }),
    );
  });
  it("P4: adding an advisory on the installed version never improves the class", () => {
    fc.assert(
      fc.property(arbFacts, severity, fc.integer({ min: 1, max: 5 }), (f, sev, count) => {
        if (f.privateOrLocal) return;
        const base = triage({ ...f, advisoriesInstalled: { state: "none" } });
        const worse = triage({ ...f, advisoriesInstalled: { state: "found", count, severity: sev } });
        expect(CLASS_RANK[worse.class]).toBeGreaterThanOrEqual(CLASS_RANK[base.class]);
        expect(worse.class).not.toBe("Healthy");
        expect(worse.class).not.toBe("Finished-Stable");
      }),
      { numRuns: 1000 },
    );
  });
  it("P4: a higher severity never improves the class", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        const order = ["low", "medium", "high", "critical"] as const;
        let last = -1;
        for (const s of order) {
          const rank = CLASS_RANK[triage({ ...f, advisoriesInstalled: { state: "found", count: 1, severity: s } }).class];
          expect(rank).toBeGreaterThanOrEqual(last);
          last = rank;
        }
      }),
    );
  });
  it("P6: total and deterministic, with a reason and one evidence item for each reason", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        const a = triage(f);
        expect(triage(f)).toEqual(a);
        expect(a.reasons.length).toBeGreaterThan(0);
        expect(a.evidence).toHaveLength(a.reasons.length);
        a.evidence.forEach((e, i) => expect(e.fact).toBe(a.reasons[i]));
      }),
      { numRuns: 1000 },
    );
  });
  it("P6: a private package gets the same Unknown result whatever else is claimed", () => {
    fc.assert(
      fc.property(arbFacts, (f) => {
        const t = triage({ ...f, privateOrLocal: true });
        expect(t.class).toBe("Unknown");
        expect(t.recommendation).toBeNull();
      }),
    );
  });
});

describe("a source repository that deps.dev did not verify", () => {
  const unverified = { sourceRepoVerified: false } as const;
  it("cannot make a package Healthy or Finished-Stable (the class comes from registry data only)", () => {
    expect(r({ ...unverified, deep: done({ status: "alive" }) })).toEqual(r({ ...unverified, deep: { state: "not-checked" } }));
    expect(r({ ...unverified, deep: done({ status: "complete" }) })).toEqual(r({ ...unverified, deep: { state: "not-checked" } }));
    expect(r({ ...unverified, deep: done({ status: "complete" }) })[0]).not.toBe("Finished-Stable");
  });
  it("says so in a reason, so the row does not look verified", () => {
    const t = triage(facts({ ...unverified, deep: done({ status: "alive" }) }));
    expect(t.reasons.join(" ")).toContain("did not verify it");
  });
  it("still counts bad news: a dead or archived repository, and a single contributor", () => {
    expect(r({ ...unverified, deep: done({ status: "dead" }) })[0]).toBe("Critical");
    expect(r({ ...unverified, deep: done({ archived: true }) })[0]).toBe("Critical");
    expect(r({ ...unverified, deep: done({ singleContributor: true }) })).toEqual(["Watch", "Monitor"]);
  });
  it("verified alive is still Healthy", () => {
    expect(r({ sourceRepoVerified: true, deep: done({ status: "alive" }) })).toEqual(["Healthy", "Keep"]);
  });
  it("P7: for any package, an unverified alive or complete repository gives the same class and recommendation as no deep check", () => {
    fc.assert(
      fc.property(
        fc.record({
          installedKnown: fc.boolean(),
          daysSinceLatestRelease: fc.option(fc.integer({ min: 0, max: 4000 }), { nil: null }),
          maintainedScore: fc.option(fc.integer({ min: 0, max: 10 }), { nil: null }),
          deprecatedInstalled: fc.option(fc.boolean(), { nil: null }),
          deprecatedLatest: fc.option(fc.boolean(), { nil: null }),
          status: fc.constantFrom("alive" as const, "complete" as const),
        }),
        ({ status, ...rest }) => {
          const base = facts({ ...rest, ...unverified });
          const withDeep = triage({ ...base, deep: done({ status, singleContributor: false, activeFork: null }) });
          const without = triage({ ...base, deep: { state: "not-checked" } });
          return withDeep.class === without.class && withDeep.recommendation === without.recommendation;
        },
      ),
    );
  });
});

describe("plain wording found by a live run (2026-12-02)", () => {
  it("says advisory and advisories, never 'advisorys'", () => {
    const one = triage(facts({ advisoriesInstalled: found("high", 1) })).reasons.join(" ");
    const four = triage(facts({ advisoriesInstalled: found("high", 4) })).reasons.join(" ");
    expect(one).toContain("1 advisory on the installed version");
    expect(four).toContain("4 advisories on the installed version");
    expect(four).not.toContain("advisorys");
  });
  it("still says days with a plain s", () => {
    const reasons = triage(facts({ daysSinceLatestRelease: 30 })).reasons.join(" ");
    expect(reasons).toContain("30 days ago");
    expect(triage(facts({ daysSinceLatestRelease: 1 })).reasons.join(" ")).toContain("1 day ago");
  });
});