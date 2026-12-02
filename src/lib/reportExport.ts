import type { Report } from "./report";
import { stripLinks } from "./textSafety";

// The whole-report export: REPORT.md and REPORT.json. It holds what POST /api/autopsy returned (status, score, cause of
// death, evidence, steps, verified alternatives). The sections that load later (community fixes, ecosystem record,
// timeline, recovery plan) have their own downloads, and this file says so instead of leaving them out silently.
// See .kiro/specs/report-export.

export const EXPORT_VERSION = 1 as const;

/** One line of plain text: whitespace collapsed, links removed, Markdown and HTML characters neutralised. */
export function mdLine(input: string): string {
  return stripLinks(input)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\`*_{}[\]()#+!|~])/g, "\\$1")
    .replace(/@/g, "@\u200b");
}

const githubRepo = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/;

/** A repository link, only when it is a plain github.com repository address. Anything else is text, not a link. */
function repoLink(label: string, url: string | null): string {
  return url !== null && githubRepo.test(url) ? `[${mdLine(label)}](${url})` : mdLine(label);
}

/** Said in both files, so nobody mistakes the export for the whole report page. */
export const NOT_INCLUDED =
  "Community fixes, the ecosystem record, the project timeline and the recovery plan load separately on the report page and are not in this file. The recovery plan has its own download, RECOVERY_PLAN.md.";

const unknownIfNull = (v: string | number | null | undefined): string => (v === null || v === undefined ? "unknown" : String(v));

export function buildReportMd(report: Report, generatedAt: string): string {
  const { vitals, autopsy } = report;
  const scoreName = vitals.status === "complete" ? "Health score" : "Revival Score";
  const lines: string[] = [
    `# Autopsy report: ${mdLine(vitals.owner)}/${mdLine(vitals.repo)}`,
    "",
    `Repository: ${repoLink(`${vitals.owner}/${vitals.repo}`, vitals.url)}`,
    `Generated: ${mdLine(generatedAt)} by Séance. This is a reading of public GitHub data, not a promise.`,
    ...(report.savedExample ? [`Note: this is a saved example report from ${mdLine(report.savedExample.savedAt)}, not a live reading.`] : []),
    "",
    "## Status",
    "",
    `- Status: ${mdLine(vitals.status)}`,
    `- ${scoreName}: ${vitals.revival.score}/100 (${mdLine(vitals.revival.label)})`,
    ...vitals.statusReasons.map((r) => `- ${mdLine(r)}`),
    "",
    "## Vital signs",
    "",
    `- Stars: ${vitals.metadata.stars}`,
    `- Open issues: ${vitals.backlog.openIssues}`, `- Open pull requests: ${vitals.backlog.openPullRequests}`,
    `- Last push: ${unknownIfNull(vitals.metadata.pushedAt)}`,
    `- Licence: ${vitals.metadata.license ? mdLine(vitals.metadata.license.name) : "unknown"}`,
    `- Archived: ${vitals.archived ? "yes" : "no"}`,
    "",
  ];
  if (autopsy === null) {
    lines.push("## Autopsy", "", "The written autopsy is unavailable: the AI step did not answer. The numbers above do not depend on it.", "");
  } else {
    lines.push(
      "## Cause of death",
      "",
      mdLine(autopsy.causeOfDeath),
      "",
      `Time of death: ${mdLine(autopsy.timeOfDeath.date)}. ${mdLine(autopsy.timeOfDeath.reason)}`,
      `Confidence: ${autopsy.confidence}`,
      "",
      "## What it was meant to do",
      "",
      mdLine(autopsy.whatItWasMeantToDo),
      "",
      "## What broke it",
      "",
      ...autopsy.whatBrokeIt.map((x) => `- ${mdLine(x)}`),
      "",
      "## Evidence",
      "",
      ...autopsy.evidence.map((x) => `- ${mdLine(x)}`),
      "",
      "## Next steps",
      "",
      ...autopsy.resurrectionSteps.map((x) => `- [ ] ${mdLine(x)}`),
      "",
      "## Alternatives",
      "",
      ...(autopsy.modernAlternatives.length === 0
        ? ["No alternatives were suggested."]
        : autopsy.modernAlternatives.map((a) => `- ${repoLink(a.name, a.verified ? a.url : null)}: ${mdLine(a.oneLiner)} (${a.verified ? "verified on GitHub" : "not verified"})`)),
      "",
    );
  }
  lines.push("## Not in this file", "", NOT_INCLUDED, "");
  return lines.join("\n");
}

/** The report as JSON, with a version and a time. The report was already validated by the schema that produced it. */
export function buildReportJson(report: Report, generatedAt: string): string {
  return `${JSON.stringify({ exportVersion: EXPORT_VERSION, generatedAt, source: "seance", notIncluded: NOT_INCLUDED, report }, null, 2)}\n`;
}
