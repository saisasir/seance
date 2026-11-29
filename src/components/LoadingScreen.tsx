"use client";

import { useEffect, useState } from "react";
import { LOADING_ANNOUNCEMENT, LOADING_MESSAGES } from "@/lib/copy";
import { GhostIcon } from "./GhostGuide";
import { useReducedMotion } from "./useReducedMotion";

export const LOADING_ROTATE_MS = 3500;

export function LoadingScreen() {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [announced, setAnnounced] = useState(false);

  // The announcement is added after mount, so the live region changes and screen readers speak it.
  useEffect(() => setAnnounced(true), []);

  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % LOADING_MESSAGES.length), LOADING_ROTATE_MS);
    return () => clearInterval(timer);
  }, [reduced]);

  const message = reduced ? LOADING_MESSAGES[0] : (LOADING_MESSAGES[index] ?? LOADING_MESSAGES[0]);

  return (
    <div className="flex flex-col items-center gap-6 py-16 text-center">
      <div role="status" aria-live="polite" className="sr-only">
        {announced ? LOADING_ANNOUNCEMENT : ""}
      </div>
      <GhostIcon className="size-20 text-ink motion-safe:animate-float" />
      <p
        aria-hidden="true"
        className="min-h-16 max-w-md border-y-2 border-dashed border-line-strong py-3 font-typewriter text-xl font-bold sm:text-2xl"
        data-testid="loading-message"
      >
        {message}
      </p>
    </div>
  );
}
