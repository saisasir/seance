"use client";

import { useState, useSyncExternalStore } from "react";
import { nextTheme, saveTheme, type Theme } from "@/lib/theme";

/** The page's theme lives on <html data-theme>. The head script in layout.tsx sets it before the first paint. */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

const readTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
// The server cannot know the visitor's choice, so it renders the light theme. The page corrects itself on hydration.
const serverTheme = (): Theme => "light";

/** The browser's storage, or null when the browser blocks it. The caller tells the user when it is null. */
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Paints the browser's address bar to match, on phones that use it. */
function paintBrowserChrome(theme: Theme): void {
  const color = getComputedStyle(document.documentElement).getPropertyValue("--color-paper").trim();
  if (!color) return;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.removeAttribute("media");
    meta.content = color;
  }
  document.documentElement.style.colorScheme = theme;
}

export const SAVE_FAILED_MESSAGE =
  "Your browser refused to save this choice, so it lasts for this visit only. Allow site storage to keep it.";

/**
 * Switches between the light case file and the dark Halloween night. A switch, because it has two states and applies
 * at once. The choice is saved in the visitor's own browser, and nowhere else.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, serverTheme);
  const [notice, setNotice] = useState<string | null>(null);
  const dark = theme === "dark";

  function toggle() {
    const next = nextTheme(readTheme());
    document.documentElement.dataset.theme = next;
    paintBrowserChrome(next);
    setNotice(saveTheme(browserStorage(), next) ? null : SAVE_FAILED_MESSAGE);
  }

  return (
    <div className="flex flex-col-reverse items-end gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        onClick={toggle}
        className="group inline-flex min-h-11 items-center gap-3 rounded-sm border-2 border-line-strong bg-paper-light px-3 py-1.5 font-typewriter text-sm font-bold text-ink shadow-stamp transition hover:bg-paper-deep"
      >
        <span>Dark mode</span>
        <span
          aria-hidden="true"
          className="relative flex h-6 w-12 items-center rounded-sm border-2 border-ink bg-paper-deep px-0.5"
        >
          <span className={`absolute left-1 text-[0.7rem] leading-none ${dark ? "opacity-0" : "opacity-100"}`}>☀</span>
          <span className={`absolute right-1 text-[0.7rem] leading-none ${dark ? "opacity-100" : "opacity-0"}`}>☾</span>
          <span
            className={`relative z-10 block size-4 rounded-sm border-2 border-ink bg-rust ${dark ? "translate-x-6" : "translate-x-0"}`}
          />
        </span>
      </button>
      <p role="status" className="max-w-xs text-right text-sm text-ink-soft empty:hidden">
        {notice}
      </p>
    </div>
  );
}
