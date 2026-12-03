"use client";

import { useEffect, useRef, useState } from "react";
import type { CodeStudyReport } from "@/lib/codeStudy";
import { CODE_STUDY_FILE_NAME, renderCodeStudyMarkdown } from "@/lib/codeStudyMarkdown";
import { MODE_LABEL, MODE_LIMITS } from "@/lib/codeStudyPaths";
import { downloadTextFile } from "./downloadFile";
import type { CodeMoreLoader, DeeperMode, PartLoader } from "./reportParts";
import { usePart } from "./usePart";

// The code study card. Every line is plain text: file paths and notes come from the repository and are never rendered
// as HTML. The full detail is in the CODE_STUDY.md download.

export const CODE_STUDY_COPY = {
  title: "Code study",
  notRequested: "The code study was not requested.",
  loading: "Reading the file list and the first files...",
  loadingMore: "Reading more files...",
  failed: "The code study could not be loaded. Reload the page to ask again.",
  moreFailed: "The deeper study could not be loaded. Wait a minute and try again.",
  unavailable: "GitHub did not return the file list, so no code was studied. Try again later.",
  download: "Download CODE_STUDY.md",
  moreNote: "A deeper study reads more files, so it uses more GitHub requests and is rate limited.",
  moreInFile: (n: number) => `${n} more entry points are in the download.`,
  deeper: (mode: DeeperMode) =>
    mode === "deep" ? `Study more files (Deep, up to ${MODE_LIMITS.deep.maxFiles})` : `Study even more files (Extensive, up to ${MODE_LIMITS.extensive.maxFiles})`,
};

const SHOWN_ENTRY_POINTS = 8;
const OFFERED: Record<CodeStudyReport["mode"], DeeperMode[]> = { standard: ["deep", "extensive"], deep: ["extensive"], extensive: [] };

export function CodeStudy({ load, loadMore }: { load: PartLoader<CodeStudyReport> | undefined; loadMore?: CodeMoreLoader | undefined }) {
  const part = usePart(load);
  if (part.status === "idle") return <p className="text-ink-soft">{CODE_STUDY_COPY.notRequested}</p>;
  if (part.status === "loading") return <p role="status" className="text-ink-soft">{CODE_STUDY_COPY.loading}</p>;
  if (part.status === "error") return <p className="text-ink-soft">{CODE_STUDY_COPY.failed}</p>;
  return <Body first={part.value} loadMore={loadMore} />;
}

function Body({ first, loadMore }: { first: CodeStudyReport; loadMore: CodeMoreLoader | undefined }) {
  const [deeper, setDeeper] = useState<CodeStudyReport | null>(null);
  const [busy, setBusy] = useState<DeeperMode | null>(null);
  const [failed, setFailed] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const report = deeper ?? first;

  async function ask(mode: DeeperMode) {
    if (!loadMore) return;
    controller.current?.abort();
    const own = new AbortController();
    controller.current = own;
    setBusy(mode);
    setFailed(false);
    const result = await loadMore(mode, own.signal);
    if (own.signal.aborted) return;
    setBusy(null);
    if (result.ok) setDeeper(result.value);
    else setFailed(true);
  }

  if (report.status === "unavailable") return <p className="text-ink-soft">{CODE_STUDY_COPY.unavailable}</p>;
  const c = report.coverage;
  const partly = c.partial > 0 ? `, ${c.partial} of them partly` : "";
  const shown = report.entryPoints.slice(0, SHOWN_ENTRY_POINTS);
  const hidden = report.entryPoints.length - shown.length;
  const manifestsRead = report.packages.filter((p) => p.dir !== "" && p.manifestRead).length;
  const offered = loadMore ? OFFERED[report.mode] : [];

  return (
    <div className="space-y-3" data-testid="code-study">
      <p data-testid="code-study-coverage">{`Read ${c.read + c.partial} of ${c.discovered} files${partly}.`}</p>
      <p data-testid="code-study-mode">{`Mode: ${MODE_LABEL[report.mode]}, up to ${c.maxFiles} files. ${c.bytesRead} bytes read.`}</p>
      {report.packagesTotal > 0 && (
        <p data-testid="code-study-packages">{`Workspace packages: ${report.packagesTotal} found, ${manifestsRead} manifests read.`}</p>
      )}
      {report.license && <p>{`License: ${report.license.identifier}, from ${report.license.file}.`}</p>}
      {report.layers.length > 0 && (
        <div>
          <p className="font-semibold">Architecture (from folder names, approximate)</p>
          <ul className="list-disc space-y-1 pl-5" data-testid="code-study-layers">
            {report.layers.slice(0, 5).map((layer) => (
              <li key={layer.role} className="break-all">{`${layer.role}: ${layer.folders.join(", ")}`}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="font-semibold">Entry points</p>
        {report.entryPoints.length === 0 ? (
          <p>No entry points were found. The files read did not match a known entry point name or manifest field.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5" data-testid="code-study-entries">
            {shown.map((e) => (
              <li key={e.path} className="break-all">
                {`${e.path}: ${e.confidence}, ${e.read ? "read" : `not read${e.reason ? ` (${e.reason})` : ""}`}${e.package ? ` (package ${e.package})` : ""}`}
              </li>
            ))}
          </ul>
        )}
        {hidden > 0 && <p>{CODE_STUDY_COPY.moreInFile(hidden)}</p>}
      </div>
      {report.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-ink-soft">
          {report.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="underline underline-offset-4"
          onClick={() => downloadTextFile(CODE_STUDY_FILE_NAME, renderCodeStudyMarkdown(report))}
        >
          {CODE_STUDY_COPY.download}
        </button>
        {offered.map((mode) => (
          <button key={mode} type="button" className="underline underline-offset-4 disabled:opacity-50" disabled={busy !== null} onClick={() => void ask(mode)}>
            {CODE_STUDY_COPY.deeper(mode)}
          </button>
        ))}
      </div>
      {offered.length > 0 && <p className="text-ink-soft">{CODE_STUDY_COPY.moreNote}</p>}
      {busy !== null && (
        <p role="status" className="text-ink-soft">
          {CODE_STUDY_COPY.loadingMore}
        </p>
      )}
      {failed && <p role="alert">{CODE_STUDY_COPY.moreFailed}</p>}
    </div>
  );
}
