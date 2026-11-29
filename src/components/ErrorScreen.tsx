"use client";

import { useEffect, useRef } from "react";
import { ERROR_COPY, type UiErrorCode } from "@/lib/copy";
import { Tombstone } from "./Tombstone";

type Props = {
  code: UiErrorCode;
  /** Asks the API again. */
  onRetry: () => void;
  /** Goes back to the input page, for errors where asking again cannot help. */
  onHome: () => void;
};

export function ErrorScreen({ code, onRetry, onHome }: Props) {
  const copy = ERROR_COPY[code];
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div role="alert" data-error-code={code} className="flex justify-center py-6">
      <Tombstone className="w-full max-w-md text-center">
        <p aria-hidden="true" className="font-serif text-4xl text-bone-dim">
          R.I.P.
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="mt-3 font-serif text-3xl outline-none">
          {copy.headline}
        </h1>
        <p className="mt-4 text-bone-dim">{copy.happened}</p>
        <p className="mt-3">
          <span className="font-bold text-glow">Next step:</span> {copy.nextStep}
        </p>
        <button
          type="button"
          onClick={copy.retry === "home" ? onHome : onRetry}
          className="mt-8 min-h-12 rounded-lg bg-glow px-8 py-3 text-base font-bold text-crypt-950 shadow-glow hover:brightness-110"
        >
          Try again
        </button>
      </Tombstone>
    </div>
  );
}
