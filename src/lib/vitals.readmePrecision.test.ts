import { describe, expect, it } from "vitest";
import { commitAt, daysAgo, NOW, repoMeta, snapshot } from "../../test/fixtures";
import { vitalSignsSchema } from "./schemas";
import { computeVitalSigns } from "./vitals";

const GOJI_README = [
  "Goji",
  "====",
  "Goji is a minimalistic web framework that values composability and simplicity.",
  "This project has been superseded by a new version of Goji by the same",
  "author. This project is still well-loved and well-maintained, and will be for",
  "the foreseeable future, but new projects are encouraged to use `goji.io`",
  "instead.",
].join("\n");

const vitals = (...args: Parameters<typeof snapshot>) => {
  const v = computeVitalSigns({ owner: "acme", repo: "widget" }, snapshot(...args), NOW);
  expect(vitalSignsSchema.safeParse(v).success).toBe(true);
  return v;
};

/** Quiet for years with nothing waiting: the shape of zenazn/goji on 2026-11-29. */
const quietNoBacklog = { repo: repoMeta({ open_issues_count: 0 }), pulls: [], issues: [], commits: [commitAt(daysAgo(2000))] };

describe("a README that says superseded but still well-maintained", () => {
  it("is not a moved project: the signal is none, no new home is named, and the repository is complete", () => {
    const v = vitals({ ...quietNoBacklog, readme: { text: GOJI_README, truncated: false } });
    expect(v.readmeSignal).toBe("none");
    expect(v.movedTo).toBeNull();
    expect(v.status).toBe("complete");
    expect(v.revival.label).toBe("Complete, resting peacefully");
  });

  it("does not take a suppressed 'superseded by' URL as the new home", () => {
    const text = `${GOJI_README}\nSuperseded by https://github.com/goji/goji.`;
    expect(vitals({ ...quietNoBacklog, readme: { text, truncated: false } }).movedTo).toBeNull();
  });

  it("still reads the move when the README says it is no longer actively maintained, and weighs it as one signal", () => {
    // Was: dead with no backlog. signal-depth: nothing waiting means never dead, and the move becomes a named
    // warning. With a backlog, the move plus long silence (no commit in 2,000 days) is dead.
    const text = "This project has been superseded by a new version. It is no longer actively maintained.";
    const v = vitals({ ...quietNoBacklog, readme: { text, truncated: false } });
    expect(v.readmeSignal).toBe("moved");
    expect(v.status).toBe("complete");
    expect(v.statusReasons).toContain("The README says the project moved, but it names no GitHub repository as the new home.");
    const withBacklog = vitals({ ...quietNoBacklog, repo: repoMeta({ open_issues_count: 3 }), readme: { text, truncated: false } });
    expect(withBacklog.status).toBe("dead");
  });
});

describe("a README that mentions a move", () => {
  const movedReadme = { text: "# widget\n\nThis project has moved to https://github.com/acme-labs/widget-next.", truncated: false };

  it("leaves an active repository alive, and keeps the link to the new home for the report", () => {
    const v = vitals({ readme: movedReadme });
    expect(v.daysSinceLastRealCommit).toBe(10);
    expect(v.readmeSignal).toBe("moved");
    expect(v.movedTo).toEqual({ fullName: "acme-labs/widget-next", url: "https://github.com/acme-labs/widget-next" });
    expect(v.status).toBe("alive");
    expect(v.statusReasons).toContain(
      "The README mentions a move, but there was a human commit within the last year, so the project is still active.",
    );
    expect(v.statusReasons.join(" ")).not.toContain("acme-labs");
    expect(v.revival.label).not.toBe("Complete, resting peacefully");
  });

  it("still makes a repository dead when its last human commit is more than a year old", () => {
    const v = vitals({ readme: movedReadme, commits: [commitAt(daysAgo(800))] });
    expect(v.status).toBe("dead");
    expect(v.movedTo?.fullName).toBe("acme-labs/widget-next");
  });

  it("is not saved by a bot commit made yesterday", () => {
    const bot = { author: { login: "dependabot[bot]", type: "Bot" }, commit: { author: { date: daysAgo(1) }, committer: { date: daysAgo(1) } } };
    const v = vitals({ readme: movedReadme, commits: [bot, commitAt(daysAgo(800))] });
    expect(v.status).toBe("dead");
  });
});

// Was "archived and deprecated repositories stay dead with a recent commit". Since deprecated-signal-precision,
// a deprecated README needs a year without a human commit. See vitals.deprecated.test.ts for the recent case.
describe("archived repositories stay dead with a recent commit; deprecated ones when quiet", () => {
  it("archived with a moved README", () => {
    const readme = { text: "This project has moved to https://github.com/acme-labs/widget-next.", truncated: false };
    expect(vitals({ repo: repoMeta({ archived: true }), readme }).status).toBe("dead");
  });

  it("deprecated, even when it also says it is still maintained, after a year without a human commit", () => {
    const readme = { text: "This package is deprecated, but still maintained for security fixes.", truncated: false };
    const v = vitals({ readme, commits: [commitAt(daysAgo(800))] });
    expect(v.readmeSignal).toBe("deprecated");
    expect(v.status).toBe("dead");
  });
});
