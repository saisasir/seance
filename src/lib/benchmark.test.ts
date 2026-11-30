import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { benchmarkFileSchema, formatBenchmarkTable, matchText, type BenchmarkRow } from "./benchmark";

const repos = benchmarkFileSchema.parse(JSON.parse(readFileSync(new URL("../../benchmark/repos.json", import.meta.url), "utf8"))).repos;

describe("benchmark/repos.json", () => {
  it("lists 15 different repositories: 5 picked as alive, 5 as complete, 5 as dead", () => {
    expect(repos).toHaveLength(15);
    expect(new Set(repos.map((r) => r.repo.toLowerCase())).size).toBe(15);
    for (const status of ["alive", "complete", "dead"] as const) {
      expect(repos.filter((r) => r.candidateFor === status)).toHaveLength(5);
    }
  });

  it("only sets an expected status that was verified, and says how", () => {
    for (const r of repos) {
      // Two honest sources, each with a date: checked against the GitHub API, or labeled by the project owner after
      // checking the repository on GitHub.
      if (r.expected !== "TODO") {
        expect(r.note ?? "").toMatch(
          /^(Verified with the GitHub API on|Labeled by the project owner after checking the repository on GitHub,) \d{4}-\d{2}-\d{2}/,
        );
      }
    }
  });
});

describe("formatBenchmarkTable", () => {
  // evidence and source are new in signal-depth.
  const rows: BenchmarkRow[] = [
    { repo: "a/alive", expected: "alive", actual: "alive", evidence: "high", source: "release", score: 80, label: "Easy to revive", reason: "Recent commit." },
    { repo: "b/wrong", expected: "complete", actual: "dead", evidence: "medium", source: "commit", score: 20, label: "Let it rest", reason: "Archived." },
    { repo: "c/todo", expected: "TODO", actual: "complete", evidence: "low", source: "none", score: 56, label: "Complete, resting peacefully", reason: "Quiet." },
    { repo: "d/err", expected: "dead", error: "GITHUB_RATE_LIMITED" },
  ];

  it("marks matches, misses, unlabeled rows, and errors", () => {
    expect(rows.map(matchText)).toEqual(["yes", "NO", "TODO", "error"]);
  });

  it("prints one line per repository and a summary", () => {
    const table = formatBenchmarkTable(rows).split("\n");
    // Was "... match | score | label". signal-depth added the evidence and source columns.
    expect(table[0]).toMatch(/^repo\s+\| expected \| actual\s+\| match \| evidence \| source\s+\| score \| label/);
    expect(table.find((l) => l.startsWith("a/alive"))).toMatch(/\| high\s+\| release\s+\|/);
    expect(table).toHaveLength(2 + rows.length + 2);
    expect(table.find((l) => l.startsWith("d/err"))).toContain("error: GITHUB_RATE_LIMITED");
    expect(table.at(-1)).toBe("Labeled: 2, correct: 1 (50%), TODO: 1, errors: 1");
  });
});
