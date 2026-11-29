import type { Autopsy } from "./autopsy";
import type { VitalSigns } from "./schemas";

export type ResurrectInput = {
  vitals: Pick<VitalSigns, "owner" | "repo" | "revival" | "status">;
  autopsy: Pick<Autopsy, "resurrectionSteps">;
  repoUrl: string;
};

/** One line, and no raw "<" so a value can't open an HTML comment or tag in rendered Markdown. */
const inline = (s: string) => s.replace(/\s+/g, " ").trim().replace(/</g, "&lt;");

export function generateResurrectMd({ vitals, autopsy, repoUrl }: ResurrectInput): string {
  // A complete project's score is a health score, not a measure of how hard a revival would be.
  const scoreName = vitals.status === "complete" ? "Health score" : "Revival Score";
  return [
    `# Resurrecting ${inline(vitals.owner)}/${inline(vitals.repo)}`,
    "",
    `Repository: ${inline(repoUrl)}`,
    "",
    `${scoreName}: ${vitals.revival.score}/100 (${inline(vitals.revival.label)})`,
    "",
    "## Resurrection steps",
    "",
    ...autopsy.resurrectionSteps.map((step) => `- [ ] ${inline(step)}`),
    "",
  ].join("\n");
}
