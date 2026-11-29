import { z } from "zod";
import { repoFullName } from "./schemas";
import { STATUSES, type ActivitySource, type EvidenceStrength, type RepoStatus } from "./status";

/** One hand-labeled repository. "TODO" means nobody has labeled it yet. */
export const benchmarkEntrySchema = z.object({
  repo: repoFullName,
  /** What the repository was picked to represent. Not a label. */
  candidateFor: z.enum(STATUSES),
  expected: z.union([z.enum(STATUSES), z.literal("TODO")]),
  note: z.string().optional(),
});
export const benchmarkFileSchema = z.object({ repos: z.array(benchmarkEntrySchema).min(1) });
export type BenchmarkEntry = z.infer<typeof benchmarkEntrySchema>;

export type BenchmarkRow =
  | {
      repo: string;
      expected: BenchmarkEntry["expected"];
      actual: RepoStatus;
      evidence: EvidenceStrength;
      source: ActivitySource;
      score: number;
      label: string;
      reason: string;
    }
  | { repo: string; expected: BenchmarkEntry["expected"]; error: string };

export function matchText(row: BenchmarkRow): "yes" | "NO" | "TODO" | "error" {
  if ("error" in row) return "error";
  if (row.expected === "TODO") return "TODO";
  return row.expected === row.actual ? "yes" : "NO";
}

const pad = (s: string, width: number) => (s.length >= width ? s : s + " ".repeat(width - s.length));

/** A plain-text table, plus a summary line of matches among labeled rows. */
export function formatBenchmarkTable(rows: readonly BenchmarkRow[]): string {
  const header = ["repo", "expected", "actual", "match", "evidence", "source", "score", "label", "first reason"];
  const body = rows.map((r) =>
    "error" in r
      ? [r.repo, r.expected, "-", matchText(r), "-", "-", "-", "-", `error: ${r.error}`]
      : [r.repo, r.expected, r.actual, matchText(r), r.evidence, r.source, String(r.score), r.label, r.reason],
  );
  const widths = header.map((h, i) => Math.min(60, Math.max(h.length, ...body.map((cells) => (cells[i] ?? "").length))));
  const line = (cells: string[]) => cells.map((c, i) => pad(c, widths[i] ?? 0)).join(" | ").trimEnd();

  const labeled = rows.filter((r) => matchText(r) === "yes" || matchText(r) === "NO");
  const correct = labeled.filter((r) => matchText(r) === "yes").length;
  const todo = rows.filter((r) => r.expected === "TODO").length;
  const errors = rows.filter((r) => "error" in r).length;

  return [
    line(header),
    widths.map((w) => "-".repeat(w)).join("-|-"),
    ...body.map(line),
    "",
    `Labeled: ${labeled.length}, correct: ${correct}${labeled.length ? ` (${Math.round((correct / labeled.length) * 100)}%)` : ""}, TODO: ${todo}, errors: ${errors}`,
  ].join("\n");
}
