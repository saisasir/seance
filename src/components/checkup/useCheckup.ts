"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { endOfStream, INITIAL_STATE, reduceEvent, type CheckupState } from "@/lib/checkup";
import { CHECKUP_ERRORS } from "@/lib/checkupCopy";
import { createLineSplitter } from "@/lib/ndjson";

/** The body of POST /api/checkup. */
export type CheckupRequest =
  | { manifest: string; filename?: string; includeDev: boolean }
  | { githubUrl: string; includeDev: boolean }
  | { packages: { ecosystem: "NPM" | "PYPI"; name: string; version: string | null }[] };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type CheckupView = {
  state: CheckupState;
  /** A message for an error that ended the scan, or null. It says what happened and what to do. */
  message: string | null;
  start: (request: CheckupRequest) => void;
  reset: () => void;
};

/** An error body from the API: { error: { code } }. Anything else is treated as an internal error. */
async function apiErrorCode(res: Response): Promise<keyof typeof CHECKUP_ERRORS> {
  try {
    const body: unknown = await res.json();
    const code = (body as { error?: { code?: unknown } })?.error?.code;
    if (typeof code === "string" && code in CHECKUP_ERRORS) return code as keyof typeof CHECKUP_ERRORS;
  } catch {
    // A body that is not JSON (a proxy's error page) falls back to the status below.
  }
  return res.status === 429 ? "RATE_LIMITED" : "INTERNAL_ERROR";
}

/** Runs a scan and folds the NDJSON stream into state. Never throws: every failure becomes a message. */
export function useCheckup(fetchImpl?: FetchLike): CheckupView {
  const [state, setState] = useState<CheckupState>(INITIAL_STATE);
  const [message, setMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const start = useCallback(
    (request: CheckupRequest) => {
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;
      setMessage(null);
      setState({ ...INITIAL_STATE, phase: "running" });
      const doFetch: FetchLike = fetchImpl ?? ((input, init) => fetch(input, init));

      void (async () => {
        let res: Response;
        try {
          res = await doFetch("/api/checkup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request), signal: abort.signal });
        } catch {
          // fetch rejects when the request never got an answer, or when the caller aborted it.
          if (abort.signal.aborted) return;
          setState({ ...INITIAL_STATE, phase: "error" });
          setMessage(CHECKUP_ERRORS.OFFLINE);
          return;
        }
        if (!res.ok || res.body === null) {
          const code = res.ok ? "INTERNAL_ERROR" : await apiErrorCode(res);
          setState({ ...INITIAL_STATE, phase: "error" });
          setMessage(CHECKUP_ERRORS[code]);
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const splitter = createLineSplitter();
        let local: CheckupState = { ...INITIAL_STATE, phase: "running" };
        const apply = (events: ReturnType<typeof splitter.push>["events"]) => {
          if (events.length === 0) return;
          for (const e of events) local = reduceEvent(local, e);
          setState(local);
        };
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            apply(splitter.push(decoder.decode(value, { stream: true })).events);
          }
          apply(splitter.push(decoder.decode()).events);
          apply(splitter.flush().events);
        } catch {
          // A dropped connection ends the loop here. The state then reads as interrupted, below.
          if (abort.signal.aborted) return;
        }
        if (abort.signal.aborted) return;
        local = endOfStream(local);
        setState(local);
        if (local.phase === "error" && local.errorCode !== null) setMessage(CHECKUP_ERRORS[local.errorCode]);
      })();
    },
    [fetchImpl],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(INITIAL_STATE);
    setMessage(null);
  }, []);

  return { state, message, start, reset };
}
