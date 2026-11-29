import type { Autopsy } from "./autopsy";
import type { VitalSigns } from "./schemas";

export type ResurrectInput = { vitals: VitalSigns; autopsy: Autopsy; repoUrl: string };

/** One line, and no raw "<" so a value can't open an HTML comment or tag in rendered Markdown. */
const inline = (s: string) => s.replace(/\s+/g, " ").trim().replace(/</g, "&lt;");

export function generateResurrectMd({ vitals, autopsy, repoUrl }: ResurrectInput): string {
  return [
    `# Resurrecting ${inline(vitals.owner)}/${inline(vitals.repo)}`,
    "",
    `Repository: ${inline(repoUrl)}`,
    "",
    `Revival Score: ${vitals.revival.score}/100 (${inline(vitals.revival.label)})`,
    "",
    "## Resurrection steps",
    "",
    ...autopsy.resurrectionSteps.map((step) => `- [ ] ${inline(step)}`),
    "",
  ].join("\n");
}
