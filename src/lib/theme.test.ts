import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isTheme, nextTheme, resolveTheme, saveTheme, THEME_INIT_SCRIPT, THEME_STORAGE_KEY, THEMES } from "./theme";

describe("resolveTheme", () => {
  it("lets a saved choice beat the system setting", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("follows the system setting when nothing is saved", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(undefined, false)).toBe("light");
  });

  it("treats any other stored text as no choice", () => {
    fc.assert(
      fc.property(
        fc.string().filter((s) => s !== "light" && s !== "dark"),
        fc.boolean(),
        (stored, prefersDark) => resolveTheme(stored, prefersDark) === (prefersDark ? "dark" : "light"),
      ),
    );
  });

  it("always returns a known theme", () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: null }), fc.boolean(), (stored, prefersDark) =>
        THEMES.includes(resolveTheme(stored, prefersDark)),
      ),
    );
  });
});

describe("nextTheme and isTheme", () => {
  it("flips between the two themes, and twice returns to the start", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
    for (const theme of THEMES) expect(nextTheme(nextTheme(theme))).toBe(theme);
  });

  it("accepts only the two theme names", () => {
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("Dark")).toBe(false);
    expect(isTheme(null)).toBe(false);
  });
});

describe("saveTheme", () => {
  it("writes the choice under the storage key and reports success", () => {
    const saved: Record<string, string> = {};
    expect(saveTheme({ setItem: (k, v) => void (saved[k] = v) }, "dark")).toBe(true);
    expect(saved).toEqual({ [THEME_STORAGE_KEY]: "dark" });
  });

  it("reports failure when the browser refuses, instead of throwing", () => {
    const refuses = {
      setItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(saveTheme(refuses, "dark")).toBe(false);
  });

  it("reports failure when there is no storage at all", () => {
    expect(saveTheme(null, "light")).toBe(false);
  });
});

/** Runs the real head script against a fake page. */
function runInitScript(opts: { stored: string | null; prefersDark: boolean; storageThrows?: boolean }): string | undefined {
  const document = { documentElement: { dataset: {} as Record<string, string> } };
  const window = {
    localStorage: {
      getItem: (key: string) => {
        if (opts.storageThrows) throw new DOMException("blocked", "SecurityError");
        return key === THEME_STORAGE_KEY ? opts.stored : null;
      },
    },
    matchMedia: (query: string) => ({ matches: query === "(prefers-color-scheme: dark)" && opts.prefersDark }),
  };
  new Function("window", "document", THEME_INIT_SCRIPT)(window, document);
  return document.documentElement.dataset.theme;
}

describe("THEME_INIT_SCRIPT", () => {
  it("agrees with resolveTheme for every saved value and system setting", () => {
    for (const stored of ["light", "dark", null, "", "Dark", "blue"]) {
      for (const prefersDark of [true, false]) {
        expect(runInitScript({ stored, prefersDark }), `stored=${String(stored)} prefersDark=${prefersDark}`).toBe(
          resolveTheme(stored, prefersDark),
        );
      }
    }
  });

  it("falls back to the light theme when storage is blocked", () => {
    expect(runInitScript({ stored: "dark", prefersDark: true, storageThrows: true })).toBe("light");
  });
});
