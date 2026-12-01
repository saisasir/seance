import { formatIsoDate } from "./format";
import { PRIORITIES, planReportSchema, type PlanReport } from "./recoveryPlan";
import { stripLinks } from "./textSafety";

// Exports of the recovery plan. See .kiro/specs/recovery-architect, Requirement 6.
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
  const lines: string[] = [
    `# Recovery plan for ${mdText(report.fullName)}`,
    "",
    `Generated ${formatIsoDate(report.generatedAt)} by Séance.`,
    "",
    "> Evidence IDs were checked by code. The wording of this plan is an AI's opinion, so check it against the evidence.",
    "",
    "## Summary",
    "",
    mdText(plan.summary),
    "",
  ];

  if (report.removed > 0 || report.lowered > 0) {
    if (report.removed > 0) lines.push(`Code discarded ${report.removed} AI suggestion${report.removed === 1 ? "" : "s"} that were not backed by the evidence.`, "");
    if (report.lowered > 0) lines.push(`Code lowered ${report.lowered} critical priorit${report.lowered === 1 ? "y" : "ies"} to high.`, "");
  }

  lines.push("## Actions", "");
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

  if (plan.risks.length > 0) {
    lines.push("## Risks", "");
    for (const r of plan.risks) {
      const ids = r.evidence.filter((id) => byId.has(id)).map((id) => `\`${id}\``).join(", ");
      lines.push(`- ${mdText(r.risk)} (evidence: ${ids})`);
    }
    lines.push("");
  }

  if (plan.unknowns.length > 0) {
    lines.push("## What could not be checked", "");
    for (const u of plan.unknowns) lines.push(`- ${mdText(u)}`);
    lines.push("");
  }

  lines.push("## Evidence catalogue", "");
  for (const e of report.catalogue) lines.push(`- \`${e.id}\`: ${mdText(e.value)}${link("GitHub", e.url)}`);
  lines.push("");
  return lines.join("\n");
}

/** The plan as JSON. It is validated against the report schema first, so a malformed report is never exported. */
export function generatePlanJson(report: PlanReport): string {
  return `${JSON.stringify(planReportSchema.parse(report), null, 2)}\n`;
}
