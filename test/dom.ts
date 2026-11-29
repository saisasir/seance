import { act } from "@testing-library/react";
import axe from "axe-core";
import { expect, vi } from "vitest";

/**
 * Fakes only the four timer functions the components use. Faking everything (setImmediate, performance, Date)
 * stalls React's scheduler and the test runner's own hooks.
 */
export function useFakeTimers(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
}

/**
 * Moves fake time forward in small steps, flushing React between steps. A timer that a component
 * schedules from an effect only exists after React re-renders, so one big jump would skip them.
 */
export function advance(ms: number, step = 25): void {
  for (let elapsed = 0; elapsed < ms; elapsed += step) {
    act(() => void vi.advanceTimersByTime(Math.min(step, ms - elapsed)));
  }
}

/** jsdom has no matchMedia. This fakes it so `prefers-reduced-motion: reduce` matches or not. */
export function mockReducedMotion(reduce: boolean): void {
  vi.stubGlobal(
    "matchMedia",
    (query: string): MediaQueryList =>
      ({
        matches: reduce && query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

/**
 * Runs axe-core on the rendered DOM. Color contrast needs a real layout engine, so palette.test.ts and a
 * browser check cover it. The "region" rule wants landmarks, which the app layout provides, not each component.
 */
export async function expectNoA11yViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
}
