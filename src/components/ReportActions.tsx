"use client";

import { useState } from "react";
import type { Autopsy } from "@/lib/autopsy";
import { DOWNLOAD_UNAVAILABLE } from "@/lib/copy";
import { buildReportJson, buildReportMd } from "@/lib/reportExport";
import { generateResurrectMd } from "@/lib/resurrect";
import type { Report } from "@/lib/report";
import { shareUrl } from "@/lib/shareLink";
import { downloadTextFile } from "./downloadFile";

const BUTTON =
  "min-h-11 w-full rounded-sm border-2 border-ink bg-paper-light px-5 py-2.5 font-typewriter text-base font-bold shadow-stamp transition hover:bg-paper-deep hover:text-rust-dark active:translate-y-px sm:w-auto";

type CopyStatus = "idle" | "copied" | "failed";

/** Copies the report page URL. The URL holds the repo, so anyone who opens it gets a fresh report. */
export function ShareButton({ owner, repo }: { owner: string; repo: string }) {
  const [status, setStatus] = useState<CopyStatus>("idle");

  async function copy() {
    const link = shareUrl(window.location.origin, { owner, repo });
    try {
      if (!navigator.clipboard) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(link);
      setStatus("copied");
    } catch {
      // Insecure pages and blocked permissions land here. Tell the user what to do instead.
      setStatus("failed");
    }
  }

  return (
    <div>
      <button type="button" onClick={copy} className={BUTTON}>
        Copy share link
      </button>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-soft">
        {status === "copied" && "Link copied. Pass it to a fellow mourner."}
        {status === "failed" && "The clipboard refused. Copy the link from your address bar instead."}
      </p>
    </div>
  );
}

/**
 * RESURRECT.md is built from the coroner's resurrection steps. Without them the button is shown but disabled,
 * with the reason and the next step beside it (signal-depth, Requirement 5.3).
 */
export function DownloadUnavailable() {
  return (
    <div>
      <button type="button" disabled aria-describedby="download-unavailable" className={`${BUTTON} cursor-not-allowed opacity-60`}>
        Download RESURRECT.md
      </button>
      <p id="download-unavailable" className="mt-2 min-h-5 text-sm text-ink-soft">
        {DOWNLOAD_UNAVAILABLE}
      </p>
    </div>
  );
}

export function DownloadButton({ report, autopsy }: { report: Report; autopsy: Pick<Autopsy, "resurrectionSteps"> }) {
  const [started, setStarted] = useState(false);

  function download() {
    const markdown = generateResurrectMd({
      vitals: report.vitals,
      autopsy,
      repoUrl: report.vitals.url,
    });
    downloadTextFile("RESURRECT.md", markdown);
    setStarted(true);
  }

  return (
    <div>
      <button type="button" onClick={download} className={`${BUTTON} border-rust-dark bg-rust text-paper-light hover:bg-rust-dark hover:text-paper-light`}>
        Download RESURRECT.md
      </button>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-soft">
        {started && "Download started. The checklist is yours."}
      </p>
    </div>
  );
}

/**
 * The whole report as REPORT.md or REPORT.json. It holds what the report page was built from, not the sections that
 * load later, and the file says so (.kiro/specs/report-export).
 */
export function FullReportDownloads({ report }: { report: Report }) {
  const [started, setStarted] = useState<"md" | "json" | null>(null);
  const stamp = () => new Date().toISOString();
  function saveMd() {
    downloadTextFile("REPORT.md", buildReportMd(report, stamp()));
    setStarted("md");
  }
  function saveJson() {
    downloadTextFile("REPORT.json", buildReportJson(report, stamp()), "application/json;charset=utf-8");
    setStarted("json");
  }
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={saveMd} className={BUTTON}>
          Download full report (.md)
        </button>
        <button type="button" onClick={saveJson} className={BUTTON}>
          Download full report (.json)
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm text-ink-soft">
        {started !== null && `REPORT.${started} saved. Sections that load later are not in it.`}
      </p>
    </div>
  );
}
