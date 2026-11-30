/**
 * Light and dark theme choice. Pure logic, so it is easy to test. The browser parts (reading the page, writing the
 * attribute) live in src/components/ThemeToggle.tsx and in THEME_INIT_SCRIPT below.
 */

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

/** Where the visitor's choice is remembered in their own browser. Nothing is sent to a server. */
export const THEME_STORAGE_KEY = "seance-theme";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

/**
 * A saved choice wins. With no valid saved choice, the system setting decides.
 * Any other stored text (an old value, a typo, a hand edit) counts as no choice.
 */
export function resolveTheme(stored: string | null | undefined, prefersDark: boolean): Theme {
  if (isTheme(stored)) return stored;
  return prefersDark ? "dark" : "light";
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

/** The part of Storage this module needs, so tests can pass a fake. */
export type ThemeStorage = Pick<Storage, "setItem">;

/**
 * Remembers the choice. Returns false when the browser refuses (private mode, blocked storage), so the page can say
 * the choice will not last. The theme still applies for the current visit either way.
 */
export function saveTheme(storage: ThemeStorage | null, theme: Theme): boolean {
  if (!storage) return false;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    // The caller shows the user a message when this returns false, so the failure is reported, not swallowed.
    return false;
  }
}

/**
 * Runs in the page head before the first paint, so a dark visitor never sees a light flash. It must stay in step with
 * resolveTheme: theme.test.ts runs this exact string against the same cases. It cannot import anything.
 */
export const THEME_INIT_SCRIPT = `(function () {
  var theme = "light";
  try {
    var stored = window.localStorage.getItem("${THEME_STORAGE_KEY}");
    if (stored === "light" || stored === "dark") theme = stored;
    else if (window.matchMedia("(prefers-color-scheme: dark)").matches) theme = "dark";
  } catch (error) {
    // Blocked storage or no matchMedia: the light theme is the safe default, and the toggle still works.
    theme = "light";
  }
  document.documentElement.dataset.theme = theme;
})();`;
