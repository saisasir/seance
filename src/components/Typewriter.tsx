"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "./useReducedMotion";

const TICK_MS = 25;
/** At most 120 ticks, so any text finishes in about 3 seconds. */
const MAX_TICKS = 120;

/**
 * Reveals text one chunk at a time. Screen readers get the full text at once, not the partial text.
 * With reduced motion the text appears at once. Use `key={text}` to restart for new text.
 */
export function Typewriter({ text, className = "" }: { text: string; className?: string }) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const shown = Math.min(count, text.length);
  const done = shown >= text.length;

  useEffect(() => {
    if (reduced || done) return;
    const step = Math.max(1, Math.ceil(text.length / MAX_TICKS));
    const timer = setTimeout(() => setCount((c) => Math.min(text.length, c + step)), TICK_MS);
    return () => clearTimeout(timer);
  }, [reduced, done, shown, text.length]);

  if (reduced) return <p className={className}>{text}</p>;

  return (
    <p className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, shown)}
        {!done && <span className="text-rust-dark motion-safe:animate-pulse">▍</span>}
      </span>
    </p>
  );
}
