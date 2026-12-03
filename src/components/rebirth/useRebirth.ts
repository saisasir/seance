"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UiErrorCode } from "@/lib/copy";
import type { OwnDependenciesReport } from "@/lib/ownDependencies";
import { buildRebirthPrompt, type RebirthPrompt } from "@/lib/rebirth/prompt";
import { formatRepoUrl, type RepoRef } from "@/lib/repoUrl";
import type { VitalSigns } from "@/lib/schemas";
import { fetchRebirthDependencies, fetchRebirthVitals } from "./rebirthApi";

/** The optional dependency files: still loading, or finished. `report` is null when they could not be read. */
export type DepsState = { phase: "loading" } | { phase: "done"; report: OwnDependenciesReport | null };

export type RebirthState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "error"; code: UiErrorCode }
  /** The facts are loaded. `prompt` stays null until the user presses Generate. */
  | { phase: "ready"; vitals: VitalSigns; deps: DepsState; prompt: RebirthPrompt | null };

/**
 * Loads one repository's verified facts, then its dependency files (an optional extra that fails soft), and builds the
 * prompt on request. Keeps only the newest request: an answer for an older one is dropped. Nothing is stored anywhere.
 */
export function useRebirth() {
  const [state, setState] = useState<RebirthState>({ phase: "idle" });
  const latest = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const load = useCallback(async (ref: RepoRef) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const id = ++latest.current;
    const url = formatRepoUrl(ref.owner, ref.repo);
    setState({ phase: "loading" });
    const result = await fetchRebirthVitals(url, { signal: abort.signal });
    if (id !== latest.current) return;
    if (!result.ok) {
      setState({ phase: "error", code: result.error.code });
      return;
    }
    setState({ phase: "ready", vitals: result.value, deps: { phase: "loading" }, prompt: null });
    // The dependency files are optional. A failure leaves the prompt saying that Séance did not read them.
    const deps = await fetchRebirthDependencies(url, { signal: abort.signal });
    if (id !== latest.current) return;
    setState((s) => (s.phase === "ready" ? { ...s, deps: { phase: "done", report: deps.ok ? deps.value : null } } : s));
  }, []);

  const generate = useCallback(() => {
    setState((s) => {
      if (s.phase !== "ready" || s.deps.phase === "loading") return s;
      return { ...s, prompt: buildRebirthPrompt(s.vitals, { dependencies: s.deps.report }) };
    });
  }, []);

  return { state, load, generate };
}
