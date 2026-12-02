"use client";
import { createContext, useEffect, useState, type ReactNode } from "react";
/**
 * The two empty places in the report bar that the certificate fills: one for the status and the score, one for the
 * jump buttons. The report page owns the bar so it stays on screen while you scroll. Without a page around it (in a
 * test, for example), the certificate shows its jump buttons where it is.
 */
export type BarSlots = { summary: HTMLElement | null; chips: HTMLElement | null };
export const BarSlotsContext = createContext<BarSlots | null>(null);
export type JumpLink = { href: string; label: string };
/**
 * The jump buttons. The one for the part of the page you are reading is selected, and a tap selects it at once.
 * Each is a plain link to a place on the page, so it works without JavaScript.
 */
export function JumpBar({ links, onJump }: { links: JumpLink[]; onJump?: (id: string) => void }) {
  const [selected, setSelected] = useState(links[0]?.href ?? "");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    // A target counts as "being read" while it crosses a band near the top of the window, under the bar.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting);
        const current = links.find((l) => seen.get(l.href.slice(1)));
        if (current) setSelected(current.href);
      },
      { rootMargin: "-18% 0px -70% 0px" },
    );
    for (const l of links) {
      const el = document.getElementById(l.href.slice(1));
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [links]);
  return (
    <nav aria-label="Jump to a section" className="flex flex-wrap gap-2" data-testid="jump-nav">
      {links.map((l) => (
        <a
          key={l.href}
          href={l.href}
          aria-current={selected === l.href ? "true" : undefined}
          onClick={() => {
            setSelected(l.href);
            onJump?.(l.href.slice(1));
          }}
          className="rounded-full border-2 border-ink dark:border-line-strong bg-paper-light px-3.5 py-0.5 dark:border dark:bg-tab dark:shadow-none dark:aria-[current=true]:border-[#ffb066] font-typewriter text-xs font-bold text-ink shadow-[2px_2px_0_var(--ink-shadow)] transition hover:bg-paper-deep focus-visible:outline-3 focus-visible:outline-offset-2 aria-[current=true]:translate-x-0.5 aria-[current=true]:translate-y-0.5 aria-[current=true]:border-rust aria-[current=true]:bg-rust aria-[current=true]:text-paper-light aria-[current=true]:shadow-none sm:text-sm"
        >
          {l.label}
        </a>
      ))}
    </nav>
  );
}
export function ReportBarProvider({ summary, chips, children }: { summary: HTMLElement | null; chips: HTMLElement | null; children: ReactNode }) {
  return <BarSlotsContext.Provider value={{ summary, chips }}>{children}</BarSlotsContext.Provider>;
}