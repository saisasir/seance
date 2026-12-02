import { formatIsoDate } from "./format";
import { VERDICT_LABEL } from "./planDecision";
import { NOT_ENOUGH_EVIDENCE, PRIORITIES, planReportSchema, type PlanItem, type PlanReport } from "./recoveryPlan";
import { stripLinks } from "./textSafety";

// Exports of the recovery plan. See .kiro/specs/recovery-architect, Requirement 6, and
// .kiro/specs/recovery-plan-sections, Requirement 8.
// Everything from GitHub or the AI is escaped, and links come only from the evidence catalogue.

const AREA_LABEL: Record<string, string> = {
  dependencies: "Dependencies",
  security: "Security",
  community: "Community",
  testing: "Testing",
  deployment: "Deployment",
  maintenance: "Maintenance",
  architecture: "Architecture",
};
const PRIORITY_LABEL: Record<(typeof PRIORITIES)[number], string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };
const PHASE_LABEL = { firstWeek: "First week", firstMonth: "First month", later: "Later" } as const;
const STATE_LABEL = { works: "Works", broken: "Broken" } as const;

/** Only github.com repository and pull request addresses are ever written as links. */
const SAFE_LINK = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(?:\/pull\/\d+)?$/;

/** A zero-width space. After "@" it stops GitHub from turning the next word into a mention that pings a real person. */
const ZWSP = "\u200b";

/**
 * One line of plain text for Markdown. Whitespace collapses, anything a renderer could turn into a link is removed
 * (web addresses, other URL schemes, bare host names, which also covers e-mail addresses), "@" cannot start a
 * mention, "<" and ">" become entities so nothing can open a tag or an HTML comment, and characters that Markdown
 * reads as formatting get a backslash. The link rules are shared with the plan checks in textSafety.ts.
 */
export function mdText(s: string): string {
  return stripLinks(s.replace(/\s+/g, " ").trim())
    .replace(/@/g, `@${ZWSP}`)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\\`*_[\]()#|!~]/g, (c) => `\\${c}`);
}

const link = (label: string, url: string | null): string => (url !== null && SAFE_LINK.test(url) ? ` [${mdText(label)}](${url})` : "");

/** The plan as a Markdown checklist. Evidence IDs are code spans. The schema only allows IDs of letters, digits and . _ / - */
export function generatePlanMd(report: PlanReport): string {
  const byId = new Map(report.catalogue.map((e) => [e.id, e]));
  const { plan } = report;
  const ids = (list: readonly string[]) => list.filter((id) => byId.has(id)).map((id) => `\`${id}\``).join(", ");
  const item = (i: PlanItem, prefix = "") => `- ${prefix}${mdText(i.text)} (evidence: ${ids(i.evidence)})`;
  const section = (title: string, items: readonly string[]): string[] => ["", `## ${title}`, "", ...(items.length > 0 ? items : [NOT_ENOUGH_EVIDENCE])];

  const lines: string[] = [
    `# Recovery plan for ${mdText(report.fullName)}`,
    "",
    `Generated ${formatIsoDate(report.generatedAt)} by Séance.`,
    "",
    "> Evidence IDs were checked by code. The wording of this plan is an AI's opinion, so check it against the evidence.",
  ];

  const notes: string[] = [];
  if (report.removed > 0) notes.push(`Code discarded ${report.removed} AI suggestion${report.removed === 1 ? "" : "s"} that were not backed by the evidence.`);
  if (report.lowered > 0) notes.push(`Code lowered ${report.lowered} critical priorit${report.lowered === 1 ? "y" : "ies"} to high.`);
  if (report.capped > 0) notes.push(`Code cut ${report.capped} item${report.capped === 1 ? "" : "s"} that went over the limit for a section.`);
  for (const n of notes) lines.push("", n);

  lines.push(...section("1. Executive summary", [mdText(plan.summary)]));
  lines.push(...section("2. Root causes", plan.rootCauses.map((i) => item(i))));
  lines.push(...section("3. Current state", plan.currentState.map((i) => item(i, `${STATE_LABEL[i.state]}: `))));

  lines.push("", "## 4. Priority actions", "");
  for (const priority of PRIORITIES) {
    for (const a of plan.actions.filter((x) => x.priority === priority)) {
      lines.push(`### ${PRIORITY_LABEL[priority]}: ${mdText(a.title)}`, "", `Area: ${AREA_LABEL[a.area] ?? mdText(a.area)}`, "", mdText(a.why), "");
      for (const s of a.steps) lines.push(`- [ ] ${mdText(s)}`);
      lines.push("", "Evidence:", "");
      for (const id of a.evidence) {
        const e = byId.get(id);
        if (e) lines.push(`- \`${e.id}\`: ${mdText(e.value)}${link("GitHub", e.url)}`);
      }
      lines.push("");
    }
  }
  lines.pop(); // the blank line after the last action; the next section adds its own

  lines.push(...section("5. Migration and dependency plan", plan.migration.map((i) => item(i))));
  lines.push(...section("6. Testing strategy", plan.testing.map((i) => item(i))));
  lines.push(...section("7. Deployment and release plan", plan.deployment.map((i) => item(i))));

  lines.push("", "## 8. Roadmap");
  const phases = (["firstWeek", "firstMonth", "later"] as const).map((p) => [p, plan.roadmap[p]] as const);
  if (phases.every(([, items]) => items.length === 0)) {
    lines.push("", NOT_ENOUGH_EVIDENCE);
  } else {
    for (const [phase, items] of phases) {
      lines.push("", `### ${PHASE_LABEL[phase]}`, "", ...(items.length > 0 ? items.map((i) => item(i, "[ ] ")) : [NOT_ENOUGH_EVIDENCE]));
    }
  }

  lines.push(
    ...section(
      "9. Risks",
      plan.risks.map((r) => `- ${mdText(r.risk)} (evidence: ${ids(r.evidence)})`),
    ),
  );

  const d = plan.decision;
  const decision: string[] = [];
  if (d.recommendation) decision.push(`Code recommendation: ${mdText(d.recommendation.title)}. ${mdText(d.recommendation.detail)}`, "");
  if (d.verdict !== null) {
    decision.push(`AI verdict: ${VERDICT_LABEL[d.verdict]}.`, "", ...d.reasons.map((r) => item(r)));
  } else if (d.conflict) {
    decision.push("The AI's verdict contradicted the code's recommendation or the project's status, so code dropped it.");
  } else if (d.recommendation) {
    decision.push("The AI gave no verdict that the evidence supports.");
  }
  lines.push("", "## 10. Decision", "", ...(d.recommendation || d.verdict !== null || d.conflict ? decision : [NOT_ENOUGH_EVIDENCE]));

  if (plan.unknowns.length > 0) {
    lines.push("", "## What could not be checked", "");
    for (const u of plan.unknowns) lines.push(`- ${mdText(u)}`);
  }

  lines.push("", "## Evidence catalogue", "");
  for (const e of report.catalogue) lines.push(`- \`${e.id}\`: ${mdText(e.value)}${link("GitHub", e.url)}`);
  lines.push("");
  return lines.join("\n");
}

/** The plan as JSON. It is validated against the report schema first, so a malformed report is never exported. */
export function generatePlanJson(report: PlanReport): string {
  return `${JSON.stringify(planReportSchema.parse(report), null, 2)}\n`;
}
