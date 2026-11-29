import { describe, expect, it } from "vitest";
import { CLAUDE_CODE_README } from "../../test/claudeCodeReadme";
import { commitAt, daysAgo, NOW, repoMeta, snapshot } from "../../test/fixtures";
import { vitalSignsSchema } from "./schemas";
import { computeVitalSigns } from "./vitals";

const vitals = (...args: Parameters<typeof snapshot>) => {
  const v = computeVitalSigns({ owner: "anthropics", repo: "claude-code" }, snapshot(...args), NOW);
  expect(vitalSignsSchema.safeParse(v).success).toBe(true);
  return v;
};

describe("anthropics/claude-code", () => {
  it("is alive: its README deprecates npm installation, not the project, and a human committed today", () => {
    const v = vitals({
      repo: repoMeta({ full_name: "anthropics/claude-code", pushed_at: daysAgo(0) }),
      commits: [commitAt(daysAgo(0)), commitAt(daysAgo(1))],
      readme: { text: CLAUDE_CODE_README, truncated: false },
    });
    expect(v.readmeSignal).toBe("none");
    expect(v.status).toBe("alive");
    expect(v.statusReasons[0]).toBe("The last human commit was today.");
  });
});

describe("a README that deprecates the whole project", () => {
  const readme = { text: "# widget\n\nThis package is deprecated, but still maintained for security fixes.", truncated: false };

  it("is alive with a recent human commit, with a reason that never repeats the README", () => {
    const v = vitals({ readme });
    expect(v.readmeSignal).toBe("deprecated");
    expect(v.status).toBe("alive");
    expect(v.statusReasons).toContain(
      "The README says the project is deprecated, but there was a human commit within the last year, so the project is still active.",
    );
    expect(v.statusReasons.join(" ")).not.toContain("security fixes");
  });

  it("is dead when the last human commit is more than a year old", () => {
    expect(vitals({ readme, commits: [commitAt(daysAgo(800))] }).status).toBe("dead");
  });

  it("is dead when archived, whatever the commits say", () => {
    expect(vitals({ readme, repo: repoMeta({ archived: true }), commits: [commitAt(daysAgo(0))] }).status).toBe("dead");
  });
});
