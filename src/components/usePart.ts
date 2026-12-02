"use client";

import { useEffect, useState } from "react";
import type { PartLoader } from "./reportParts";

/** What a card that reads a loaded report part knows: it was not asked for, it is loading, it failed, or it has the data. */
export type PartState<T> = { status: "idle" } | { status: "loading" } | { status: "error" } | { status: "ready"; value: T };

/**
 * Reads a report part for a card that shows it next to other things (the timeline and the simulator). The loaders are
 * shared per page (see sharedLoader), so this adds no request. The card never retries: the section that owns the
 * part has the retry button.
 */
export function usePart<T>(load: PartLoader<T> | undefined): PartState<T> {
  const [state, setState] = useState<PartState<T>>(load ? { status: "loading" } : { status: "idle" });
  useEffect(() => {
    if (!load) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    void load(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { status: "ready", value: result.value } : { status: "error" });
    });
    return () => controller.abort();
  }, [load]);
  return state;
}
