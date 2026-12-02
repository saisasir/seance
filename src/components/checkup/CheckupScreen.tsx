"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CaseFile } from "../CaseFile";
import { CHECKUP_ERRORS, CHECKUP_LOADING, CHECKUP_TAGLINE, CHECKUP_TITLE, INTERRUPTED } from "@/lib/checkupCopy";
import { decodeShare, type ShareEntry } from "@/lib/checkupShare";
import { CheckupForm } from "./CheckupForm";
import { CheckupResults } from "./CheckupResults";
import { useCheckup } from "./useCheckup";

/**
 * The check-up page: intake form and the streamed results. The results hold the two exports (share link, TRIAGE.md).
 * Nothing is stored. A share link holds only package names and exact versions, in the part of the address after "#",
 * which the browser never sends to the server by itself (.kiro/specs/dependency-checkup).
 */
export function CheckupScreen() {
  const checkup = useCheckup();
  const { state, message } = checkup;
  const [shared, setShared] = useState<ShareEntry[] | null>(null);
  const [shareProblem, setShareProblem] = useState(false);

  // A link with "#c=..." arrives pre-filled. Only the browser reads it. A bad one says so and changes nothing else.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "" || hash === "#") return;
    const decoded = decodeShare(hash);
    if (decoded.ok) setShared(decoded.value);
    else setShareProblem(true);
  }, []);

  return (
    <div className="flex flex-col gap-8">
      <header>
        <Link href="/" className="font-typewriter text-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2">
          Back to the front door
        </Link>
        <h1 className="mt-4 font-typewriter text-4xl font-bold tracking-tight sm:text-6xl">{CHECKUP_TITLE}</h1>
        <p className="mt-3 max-w-xl text-lg text-ink-soft">{CHECKUP_TAGLINE}</p>
      </header>

      <CaseFile tab="Check-up intake" className="w-full">
        {shareProblem && (
          <p role="alert" className="mb-4 font-bold text-rust-dark">
            {CHECKUP_ERRORS.BAD_LINK}
          </p>
        )}
        <CheckupForm onScan={checkup.start} busy={state.phase === "running"} shared={shared} />
      </CaseFile>

      {state.phase === "running" && state.rows.length === 0 && (
        <p role="status" className="font-typewriter text-lg">
          {CHECKUP_LOADING}
        </p>
      )}

      {message !== null && (
        <p role="alert" className="font-bold text-rust-dark" data-testid="checkup-error">
          {message}
        </p>
      )}

      {state.phase === "interrupted" && (
        <p role="alert" className="font-bold text-rust-dark" data-testid="checkup-interrupted">
          {INTERRUPTED}
        </p>
      )}

      {state.rows.length > 0 && <CheckupResults state={state} />}
    </div>
  );
}
