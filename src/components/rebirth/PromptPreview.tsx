"use client";
import { forwardRef, useState } from "react";
import type { RebirthPrompt } from "@/lib/rebirth/prompt";
import { COPIED, COPY_FAILED, COPY_PROMPT, DOWNLOAD_PROMPT, GHOST_PROMPT, PROMPT_HEADING, PROMPT_NOTE, PROMPT_PREVIEW_LABEL } from "@/lib/rebirthCopy";
import { downloadTextFile } from "../downloadFile";
import { RebirthGhost } from "./RebirthGhost";

const BUTTON =
  "min-h-11 rounded-sm border-2 border-ink bg-paper px-5 py-2 font-typewriter text-sm font-bold uppercase tracking-wider text-ink shadow-card transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2 active:translate-y-px";

/** The generated Markdown: preview, Copy and Download. Both actions use the generated text unchanged. */
export const PromptPreview = forwardRef<HTMLHeadingElement, { prompt: RebirthPrompt }>(function PromptPreview({ prompt }, headingRef) {
  const [message, setMessage] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt.markdown);
      setMessage(COPIED);
    } catch {
      // The browser refused (no permission, or an insecure page): say what to do instead.
      setMessage(COPY_FAILED);
    }
  }

  return (
    <section aria-labelledby="rebirth-prompt-heading" className="flex flex-col gap-3">
      <RebirthGhost line={GHOST_PROMPT} />
      <h2 id="rebirth-prompt-heading" ref={headingRef} tabIndex={-1} className="font-typewriter text-2xl font-bold outline-none">
        {PROMPT_HEADING}
      </h2>
      <p className="text-sm text-ink-soft">{PROMPT_NOTE}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => void copy()} className={BUTTON}>
          {COPY_PROMPT}
        </button>
        <button type="button" onClick={() => downloadTextFile(prompt.filename, prompt.markdown)} className={BUTTON}>
          {DOWNLOAD_PROMPT}
        </button>
      </div>
      <p role="status" className="min-h-5 text-sm">
        {message}
      </p>
      <p className="font-typewriter text-xs text-ink-soft">File name: {prompt.filename}</p>
      {/* A scrollable region must be reachable by keyboard, so it takes focus and has a name. */}
      <pre
        tabIndex={0}
        aria-label={PROMPT_PREVIEW_LABEL}
        className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-sm border-2 border-ink bg-paper p-4 font-mono text-xs leading-relaxed text-ink focus-visible:outline-3 focus-visible:outline-offset-2"
      >
        {prompt.markdown}
      </pre>
    </section>
  );
});
