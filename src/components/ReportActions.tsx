"use client";

import { useState } from "react";
import { generateResurrectMd } from "@/lib/resurrect";
import type { Report } from "@/lib/report";
import { shareUrl } from "@/lib/shareLink";
import { downloadTextFile } from "./downloadFile";

const BUTTON =
  "min-h-11 rounded-lg border-2 border-bone-dim px-5 py-2 text-base font-semibold hover:border-glow hover:text-glow";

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
      <p role="status" className="mt-2 min-h-5 text-sm text-bone-dim">
        {status === "copied" && "Link copied. Pass it to a fellow mourner."}
        {status === "failed" && "The clipboard refused. Copy the link from your address bar instead."}
      </p>
    </div>
  );
}

export function DownloadButton({ report }: { report: Report }) {
  const [started, setStarted] = useState(false);

  function download() {
    const markdown = generateResurrectMd({
      vitals: report.vitals,
      autopsy: report.autopsy,
      repoUrl: report.vitals.url,
    });
    downloadTextFile("RESURRECT.md", markdown);
    setStarted(true);
  }

  return (
    <div>
      <button type="button" onClick={download} className={`${BUTTON} bg-glow text-crypt-950 hover:text-crypt-950 hover:brightness-110`}>
        Download RESURRECT.md
      </button>
      <p role="status" className="mt-2 min-h-5 text-sm text-bone-dim">
        {started && "Download started. The checklist is yours."}
      </p>
    </div>
  );
}
