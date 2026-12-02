import { describe, expect, it } from "vitest";
import { daysAgo, NOW, vitalsFixture } from "../../test/fixtures";
import type { VitalSigns } from "./schemas";
import { buildCommunityFixes, type CommunityReport } from "./communityFixes";
import { buildCatalogue, catalogueLines, evidenceEntrySchema, type Catalogue } from "./evidence";
import { checkPlan, parsePlanText, planReportSchema, SCHEMA_VERSION, type RawPlan } from "./recoveryPlan";

const community = (): CommunityReport =>
  buildCommunityFixes(
    { owner: "acme", repo: "widget", status: "dead", activeForks: [{ fullName: "carol/widget", url: "https://github.com/carol/widget", pushedAt: daysAgo(5) }], metadata: { defaultBranch: "main" } },
    {
      pulls: [{ number: 12, title: "Fix memory leak", user: { login: "eve", type: "User" }, draft: false, created_at: daysAgo(90), updated_at: daysAgo(9) }],
      pullFiles: [{ number: 12, files: [{ filename: "src/a.js", additions: 4, deletions: 1 }] }],
      forks: [],
    },
    NOW,
  );

/** `overrides` replace fields of the computed vital signs (vitalsFixture itself takes snapshot overrides). */
const catalogue = (overrides: Partial<VitalSigns> = {}, withCommunity = true): Catalogue =>
  buildCatalogue({
    vitals: { ...vitalsFixture(), ...overrides },
    community: withCommunity ? community() : null,
    alternatives: [{ name: "vitest", oneLiner: "A test runner.", verified: true, url: "https://github.com/vitest-dev/vitest" }],
  });

const action = (overrides: Partial<RawPlan["actions"][number]> = {}): RawPlan["actions"][number] => ({
  title: "Fix the CI",
  area: "testing",
  priority: "high",
  why: "CI is the first thing a contributor sees.",
  steps: ["Read the failing log"],
  evidence: ["CI"],
  ...overrides,
});

const plan = (actions: RawPlan["actions"] = [action(), action({ title: "Triage" }), action({ title: "Release" })], overrides: Partial<RawPlan> = {}): RawPlan => ({
  summary: "A small project that can be revived.",
  actions,
  risks: [],
  unknowns: [],
  ...overrides,
});

describe("buildCatalogue", () => {
  it("lists the vital signs, community findings and verified alternatives with stable IDs", () => {
    const ids = catalogue().entries.map((e) => e.id);
    // The alternative's ID comes from its verified GitHub address, not from the name the AI gave it.
    expect(ids).toEqual(
      expect.arrayContaining(["STATUS", "SCORE", "ACTIVITY", "COMMITS", "ISSUES", "BACKLOG", "CI", "LICENSE", "COMMUNITY", "DEPENDENCIES", "PR-12", "ALT-vitest-dev/vitest"]),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("builds every link from validated names, and every entry validates", () => {
    for (const e of catalogue().entries) {
      expect(evidenceEntrySchema.safeParse(e).success).toBe(true);
      if (e.url) expect(e.url).toMatch(/^https:\/\/github\.com\//);
    }
    expect(catalogue().entries.find((e) => e.id === "PR-12")?.url).toBe("https://github.com/acme/widget/pull/12");
  });

  it("writes unknown facts as unknown, never leaves them out", () => {
    const c = catalogue({ daysSinceLastActivity: null, percentUnansweredIssues: null, issueCloseRate: null, ciStatus: "unknown" });
    const value = (id: string) => c.entries.find((e) => e.id === id)?.value ?? "";
    expect(value("ACTIVITY")).toBe("Freshest activity: unknown.");
    expect(value("ISSUES")).toBe("Sampled issues with no reply: unknown. Sampled issues that are closed: unknown.");
    expect(value("CI")).toBe("CI on the default branch: unknown.");
  });

  it("adds ARCHIVED and README only when they apply, and marks them as blocking", () => {
    expect(catalogue().entries.some((e) => e.id === "ARCHIVED")).toBe(false);
    const dead = catalogue({ archived: true, readmeSignal: "deprecated", ciStatus: "failing" });
    expect([...dead.blocking].sort()).toEqual(["ARCHIVED", "CI", "README"]);
    expect(dead.entries.some((e) => e.id === "ARCHIVED")).toBe(true);
  });

  it("leaves out community entries when the section is unavailable, and unverified alternatives", () => {
    const c = buildCatalogue({
      vitals: vitalsFixture(),
      community: null,
      alternatives: [{ name: "maybe", oneLiner: "Unchecked.", verified: false, url: null }],
    });
    expect(c.entries.some((e) => e.kind === "pull" || e.kind === "fork" || e.kind === "alternative")).toBe(false);
  });

  it("records the pull request numbers and dates the AI may mention", () => {
    const c = catalogue();
    expect(c.pullNumbers.has(12)).toBe(true);
    expect(c.pullNumbers.has(13)).toBe(false);
    expect(c.dates.has(vitalsFixture().lastRealCommitDate?.slice(0, 10) ?? "none")).toBe(true);
    expect(c.dates.has("1999-01-01")).toBe(false);
  });

  it("gives the prompt one line per entry", () => {
    const c = catalogue();
    expect(catalogueLines(c)).toHaveLength(c.entries.length);
  });
});

describe("parsePlanText", () => {
  it("reads JSON inside a Markdown fence", () => {
    const r = parsePlanText(`\`\`\`json\n${JSON.stringify(plan())}\n\`\`\``);
    expect(r.ok).toBe(true);
  });

  it("explains what to fix for bad JSON and for a wrong shape, without echoing the reply", () => {
    const bad = parsePlanText("Sure! Here is a plan: {oops");
    expect(!bad.ok && bad.error).toContain("not valid JSON");
    const shape = parsePlanText(JSON.stringify({ summary: "x", actions: [], risks: [], unknowns: [] }));
    expect(!shape.ok && shape.error).toContain("actions");
    expect(!shape.ok && shape.error).not.toContain("Sure!");
  });

  it("rejects an unknown priority or area", () => {
    const r = parsePlanText(JSON.stringify(plan([action({ priority: "urgent" as never }), action(), action()])));
    expect(r.ok).toBe(false);
  });
});

describe("checkPlan", () => {
  it("keeps a plan whose evidence is real", () => {
    const r = checkPlan(plan(), catalogue());
    expect(r.ok && r.value.removed).toBe(0);
    expect(r.ok && r.value.plan.actions).toHaveLength(3);
  });

  it("removes unknown evidence IDs, and drops an action left with none", () => {
    const r = checkPlan(plan([action({ evidence: ["CI", "MADE-UP"] }), action({ evidence: ["NOPE"] }), action({ evidence: ["PR-12"] })]), catalogue());
    expect(r.ok && r.value.plan.actions.map((a) => a.evidence)).toEqual([["CI"], ["PR-12"]]);
    expect(r.ok && r.value.removed).toBe(1);
  });

  it("matches evidence IDs exactly", () => {
    const r = checkPlan(plan([action({ evidence: ["ci"] }), action({ evidence: ["PR-120"] }), action({ evidence: ["CI "] }), action()]), catalogue());
    expect(r.ok && r.value.plan.actions).toHaveLength(1);
  });

  it("drops an action that mentions a pull request that is not in the evidence", () => {
    const r = checkPlan(plan([action({ why: "Merge #99 first." }), action({ steps: ["Review PR-77"] }), action({ why: "Start with #12." }), action()]), catalogue());
    expect(r.ok && r.value.plan.actions.map((a) => a.why)).toEqual(["Start with #12.", "CI is the first thing a contributor sees."]);
    expect(r.ok && r.value.removed).toBe(2);
  });

  it("drops a risk that cites nothing real, and keeps one that does", () => {
    const r = checkPlan(plan(undefined, { risks: [{ risk: "A", evidence: ["X"] }, { risk: "B", evidence: ["BACKLOG", "X"] }] }), catalogue());
    expect(r.ok && r.value.plan.risks).toEqual([{ risk: "B", evidence: ["BACKLOG"] }]);
    expect(r.ok && r.value.removed).toBe(1);
  });

  it("replaces web addresses, and dates the evidence does not contain", () => {
    const r = checkPlan(
      plan([action({ why: "See https://evil.example/x and www.evil.example for details.", steps: ["Last commit was 2019-04-01."] }), action(), action()], {
        summary: "Visit http://evil.example. Died 2018-02-03.",
        unknowns: ["Check www.x.org"],
      }),
      catalogue(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const text = JSON.stringify(r.value.plan);
    expect(text).not.toMatch(/https?:\/\/|www\./);
    expect(r.value.plan.actions[0]?.why).toBe("See [link removed] and [link removed] for details.");
    expect(r.value.plan.actions[0]?.steps[0]).toBe("Last commit was unknown.");
    expect(r.value.plan.summary).toBe("Visit [link removed] Died unknown.");
  });

  it("keeps a date that is in the evidence", () => {
    const c = catalogue();
    const date = [...c.dates][0];
    expect(date).toBeDefined();
    const r = checkPlan(plan([action({ why: `Last human commit on ${date}.` }), action(), action()]), c);
    expect(r.ok && r.value.plan.actions[0]?.why).toBe(`Last human commit on ${date}.`);
  });

  it("lowers critical to high without blocking evidence, and keeps it with blocking evidence", () => {
    const c = catalogue({ archived: true });
    const r = checkPlan(plan([action({ priority: "critical", evidence: ["STATUS"] }), action({ priority: "critical", evidence: ["ARCHIVED"] }), action()]), c);
    expect(r.ok && r.value.plan.actions.map((a) => a.priority)).toEqual(["critical", "high", "high"]);
    expect(r.ok && r.value.lowered).toBe(1);
  });

  it("orders actions critical first and keeps the AI's order inside a priority", () => {
    const c = catalogue({ ciStatus: "failing" });
    const r = checkPlan(
      plan([
        action({ title: "low-1", priority: "low" }),
        action({ title: "high-1", priority: "high" }),
        action({ title: "crit", priority: "critical", evidence: ["CI"] }),
        action({ title: "high-2", priority: "high" }),
        action({ title: "med", priority: "medium" }),
      ]),
      c,
    );
    expect(r.ok && r.value.plan.actions.map((a) => a.title)).toEqual(["crit", "high-1", "high-2", "med", "low-1"]);
  });

  it("fails when no action is left", () => {
    const r = checkPlan(plan([action({ evidence: ["X"] }), action({ evidence: ["Y"] }), action({ evidence: ["Z"] })]), catalogue());
    expect(r).toEqual({ ok: false, error: "NO_VALID_ACTIONS" });
  });

  it("does not leave a stump of a pull request reference after cutting long text", () => {
    const why = `${"a ".repeat(148)}#12`;
    const r = checkPlan(plan([action({ why: why.slice(0, 300) }), action(), action()]), catalogue());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.plan.actions[0]?.why.match(/#\d+/g) ?? []).toEqual(r.value.plan.actions[0]?.why.includes("#12") ? ["#12"] : []);
  });
});

describe("planReportSchema", () => {
  it("accepts a checked plan with its catalogue", () => {
    const c = catalogue();
    const checked = checkPlan(plan(), c);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const report = { schemaVersion: SCHEMA_VERSION, owner: "acme", repo: "widget", fullName: "acme/widget", generatedAt: NOW.toISOString(), plan: checked.value.plan, catalogue: c.entries, removed: 0, lowered: 0, capped: 0 };
    expect(planReportSchema.safeParse(report).success).toBe(true);
  });

  it("rejects a plan that cites evidence missing from its catalogue", () => {
    const c = catalogue();
    const checked = checkPlan(plan(), c);
    if (!checked.ok) throw new Error("setup");
    const report = { schemaVersion: SCHEMA_VERSION, owner: "acme", repo: "widget", fullName: "acme/widget", generatedAt: NOW.toISOString(), plan: checked.value.plan, catalogue: c.entries.filter((e) => e.id !== "CI"), removed: 0, lowered: 0, capped: 0 };
    expect(planReportSchema.safeParse(report).success).toBe(false);
  });
});
