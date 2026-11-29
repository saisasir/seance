"use client";

import { useEffect, useRef } from "react";
import { AI_REASON_COPY, ERROR_COPY, type UiErrorCode } from "@/lib/copy";
import type { AiFailureReason } from "@/lib/errors";
import { CaseFile } from "./CaseFile";

type Props = {
  code: UiErrorCode;
  /** For AI_FAILED: why, so the screen says what to do for that reason (signal-depth). */
  aiReason?: AiFailureReason | undefined;
  /** Asks the API again. */
  onRetry: () => void;
  /** Goes back to the input page, for errors where asking again cannot help. */
  onHome: () => void;
};

export function ErrorScreen({ code, aiReason, onRetry, onHome }: Props) {
  const copy = code === "AI_FAILED" && aiReason ? AI_REASON_COPY[aiReason] : ERROR_COPY[code];
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div role="alert" data-error-code={code} data-ai-reason={aiReason} className="flex justify-center py-4">
      <CaseFile tab="Case closed early" className="w-full max-w-lg">
        <p
          aria-hidden="true"
          className="inline-block -rotate-3 rounded-sm border-4 border-rust px-3 py-1 font-typewriter text-2xl font-bold uppercase tracking-widest text-rust-dark"
        >
          Rejected
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="mt-4 font-typewriter text-3xl font-bold leading-tight outline-none">
          {copy.headline}
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-soft">{copy.happened}</p>
        <p className="mt-4 rounded-sm border-l-4 border-rust bg-paper-deep px-4 py-3 text-lg leading-relaxed">
          <span className="font-typewriter font-bold uppercase tracking-wider text-rust-dark">Next step:</span>{" "}
          {copy.nextStep}
        </p>
        <button
          type="button"
          onClick={copy.retry === "home" ? onHome : onRetry}
          className="mt-8 min-h-12 rounded-md border-2 border-ink bg-rust px-8 py-3 font-typewriter text-base font-bold uppercase tracking-wider text-paper-light shadow-stamp transition hover:bg-rust-dark active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
        >
          Try again
        </button>
      </CaseFile>
    </div>
  );
}
