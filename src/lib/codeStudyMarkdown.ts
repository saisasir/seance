// Code study, part 3: the CODE_STUDY.md download. Pure. Every value from the repository is escaped, and every link is
// built here from the verified owner, repository, branch and path. See .kiro/specs/code-study.

import type { CodeStudyReport } from "./codeStudy";
import { MODE_LABEL } from "./codeStudyPaths";

export const CODE_STUDY_FILE_NAME = "CODE_STUDY.md";

/** Escapes Markdown special characters and line breaks, so a repository value is shown as plain text. */
export function escapeMd(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/[\\`*_[\]<>|~]/g, "\\$&")
    .replace(/:(?=\/\/)/g, "\\:")
    .replace(/www\./gi, "www\\.");
}

const encodeSegment = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encodePath = (path: string): string => path.split("/").map(encodeSegment).join("/");

/** A GitHub blob link for a file that was read. The owner, repository, branch and path come from verified fields. */
export function blobUrl(report: Pick<CodeStudyReport, "owner" | "repo" | "branch">, path: string): string {
  return `https://github.com/${encodeURIComponent(report.owner)}/${encodeURIComponent(report.repo)}/blob/${encodePath(report.branch)}/${encodePath(path)}`;
}

const CONFIDENCE: Record<CodeStudyReport["entryPoints"][number]["confidence"], string> = {
  confirmed: "Confirmed (declared and in the file list)",
  inferred: "Inferred (by convention)",
  uncertain: "Uncertain",
};

const TIER: Record<CodeStudyReport["files"][number]["tier"], string> = {
  metadata: "Metadata",
  entry: "Entry point",
  inferred: "Entry point (inferred)",
  bootstrap: "Bootstrap",
  api: "API route",
  data: "Data access",
  core: "Core code",
  config: "Configuration",
  test: "Test",
};

function table(headers: string[], rows: string[][]): string[] {
  const head = `| ${headers.join(" | ")} |`;
  const rule = `| ${headers.map(() => "---").join(" | ")} |`;
  return [head, rule, ...rows.map((row) => `| ${row.join(" | ")} |`)];
}

function coverageLine(report: CodeStudyReport): string {
  const c = report.coverage;
  const partly = c.partial > 0 ? `, ${c.partial} of them partly` : "";
  return `Read ${c.read + c.partial} of ${c.discovered} files${partly}. ${c.excluded} files were excluded and ${c.notSelected} inspectable files were not selected. The limit is ${c.maxFiles} files per report, and ${c.bytesRead} bytes were read.`;
}

/** The whole CODE_STUDY.md document for one report. */
export function renderCodeStudyMarkdown(report: CodeStudyReport): string {
  const out: string[] = [];
  const c = report.coverage;
  out.push(`# Code study: ${escapeMd(report.fullName)}`, "");
  out.push(`Branch: ${escapeMd(report.branch)}. Mode: ${MODE_LABEL[report.mode]}. Generated: ${report.generatedAt}.`, "");

  if (report.status === "unavailable") {
    out.push("The file list could not be read from GitHub, so no code was studied.", "");
  }
  out.push("## Coverage", "", coverageLine(report), "");
  out.push(
    ...table(
      ["Measure", "Files"],
      [
        ["Discovered in the file list", String(c.discovered)],
        ["Excluded (secrets, lockfiles, generated, vendored, minified, binary)", String(c.excluded)],
        ["Inspectable", String(c.inspectable)],
        ["Selected to read", String(c.selected)],
        ["Read in full", String(c.read)],
        ["Read partly (first 40 KB)", String(c.partial)],
        ["Selected but not read", String(report.notRead.filter((n) => n.kind === "selected file").length)],
        ["Not selected", String(c.notSelected)],
      ],
    ),
    "",
  );
  out.push(`Byte budget: ${Math.round(c.byteBudget / 1024)} KB. Read: ${c.bytesRead} bytes. Skipped for the byte budget: ${c.skippedByBudget}. Skipped for the time limit: ${c.skippedByTime}.`);
  if (c.treeTruncated) out.push("", "GitHub truncated the file list, so these counts are for the files it returned.");
  out.push("");

  out.push("## Folder map", "");
  out.push(...table(["Top-level", "Kind", "Files"], report.folders.topLevel.map((f) => [escapeMd(f.name), f.kind, String(f.files)])), "");
  out.push(`Test files: ${report.folders.testFiles}.`);
  out.push(`CI files: ${report.folders.ciFiles.length > 0 ? report.folders.ciFiles.map(escapeMd).join(", ") : "none found"}.`);
  out.push(`Manifests at the root: ${report.folders.manifests.length > 0 ? report.folders.manifests.map(escapeMd).join(", ") : "none found"}.`, "");

  out.push("## Architecture overview (read from folder names, approximate)", "");
  if (report.layers.length === 0) out.push("No folder names matched a known role, so no overview was made.");
  else out.push(...report.layers.map((l) => `- ${escapeMd(l.role)}: ${l.folders.map(escapeMd).join(", ")} (${l.files} files)`));
  out.push("");

  if (report.packages.length > 1 || report.packagesTotal > 0) {
    const read = report.packages.filter((p) => p.dir !== "" && p.manifestRead).length;
    out.push("## Packages", "", `${report.packagesTotal} workspace packages were found and ${read} manifests were read.`, "");
    out.push(
      ...table(
        ["Directory", "Name", "Manifest read", "Entry points", "Dependencies"],
        report.packages.map((p) => [
          p.dir === "" ? "(root)" : escapeMd(p.dir),
          p.name === null ? "unknown" : escapeMd(p.name),
          p.manifestRead ? "Yes" : "No",
          String(p.entryPoints),
          p.dependencies === null ? "unknown" : String(p.dependencies),
        ]),
      ),
      "",
    );
  }

  out.push("## Stack", "");
  out.push(...(report.stack.length > 0 ? report.stack.map((s) => `- ${escapeMd(s)}`) : ["No stack was identified."]), "");

  out.push("## License", "");
  if (report.license === null) out.push("No license file was read. The file list may not include one.");
  else if (report.license.identifier === "unrecognised") {
    out.push(`The license file [${escapeMd(report.license.file)}](${blobUrl(report, report.license.file)}) was read, but its text matched no known license.`);
  } else {
    out.push(`${escapeMd(report.license.identifier)}, from [${escapeMd(report.license.file)}](${blobUrl(report, report.license.file)}).`);
  }
  out.push("");

  out.push("## Entry points", "");
  if (report.entryPoints.length === 0) out.push("No entry points were found.");
  else {
    out.push(
      ...table(
        ["Path", "Package", "Source", "Confidence", "Read"],
        report.entryPoints.map((e) => [
          `[${escapeMd(e.path)}](${blobUrl(report, e.path)})`,
          e.package ? escapeMd(e.package) : "(root)",
          escapeMd(e.source),
          escapeMd(CONFIDENCE[e.confidence]) + (e.reason ? `: ${escapeMd(e.reason)}` : ""),
          e.read ? "Yes" : "No",
        ]),
      ),
    );
  }
  out.push("");

  out.push("## Files read", "");
  if (report.files.length === 0) out.push("No file was read.");
  else {
    out.push(
      ...table(
        ["File", "Why", "Lines", "Bytes", "State"],
        report.files.map((f) => [
          `[${escapeMd(f.path)}](${blobUrl(report, f.path)})`,
          `${TIER[f.tier]}: ${escapeMd(f.why)}`,
          String(f.lines),
          String(f.bytes),
          f.state === "partial" ? "Partly read (first 40 KB)" : "Read",
        ]),
      ),
    );
  }
  out.push("");

  out.push("## Key symbols (approximate)", "");
  if (report.symbols.length === 0) out.push("No top-level symbols were found in the files that were read.");
  else {
    out.push("Found with line patterns, not a parser. Only top-level exports and definitions are listed.", "");
    out.push(
      ...table(
        ["File", "Line", "Kind", "Name", "Line text"],
        report.symbols.map((s) => [escapeMd(s.path), String(s.line), s.kind, escapeMd(s.name), escapeMd(s.quote)]),
      ),
    );
  }
  out.push("");

  out.push("## Dependencies", "");
  out.push(`${report.dependencies.count} declared in the root package.json.`);
  if (report.dependencies.items.length > 0) {
    out.push("");
    out.push(...report.dependencies.items.map((d) => `- ${escapeMd(d.name)} ${escapeMd(d.range)}${d.dev ? " (dev)" : ""}`));
  }
  out.push("");

  out.push("## Not read", "");
  if (report.notRead.length === 0) out.push("Every entry point and selected file was read.");
  else {
    out.push(...table(["Path", "Kind", "Reason"], report.notRead.map((n) => [escapeMd(n.path), n.kind, escapeMd(n.why)])));
  }
  out.push("");

  if (report.excluded.length > 0) {
    out.push("## Excluded", "");
    out.push(...report.excluded.map((x) => `- ${x.count} ${escapeMd(x.reason)}`), "");
  }

  out.push("## Notes", "");
  out.push(...report.notes.map((n) => `- ${escapeMd(n)}`), "");
  return out.join("\n");
}
