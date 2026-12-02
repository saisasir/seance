import { act, fireEvent, within } from "@testing-library/react";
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
 * Fakes matchMedia for the report: `phone` decides whether "(max-width: 767px)" matches, and motion is always reduced
 * so typed text shows at once. Use it before render.
 */
export function mockScreen(options: { phone: boolean }): void {
  vi.stubGlobal(
    "matchMedia",
    (query: string): MediaQueryList =>
      ({
        matches: query.includes("prefers-reduced-motion") ? true : query.includes("max-width: 767px") ? options.phone : false,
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
/** Fakes IntersectionObserver and gives the test the function that reports a change. */
export function mockIntersectionObserver(): { report: (entry: { isIntersecting: boolean; top: number; id?: string }) => void } {
  let callback: IntersectionObserverCallback = () => {};
  class FakeObserver {
    constructor(cb: IntersectionObserverCallback) {
      callback = cb;
    }
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return {
    report: ({ isIntersecting, top, id = "" }) =>
      act(() => {
        callback([{ isIntersecting, boundingClientRect: { top }, target: { id } } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
      }),
  };
}/**
 * Runs axe-core on the rendered DOM. Color contrast needs a real layout engine, so palette.test.ts and a
 * browser check cover it. The "region" rule wants landmarks, which the app layout provides, not each component.
 */
export async function expectNoA11yViolations(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
}

/** Opens a card across its row, the way a reader does: by pressing its "Show more" button. */
export function openCard(card: HTMLElement): void {
  fireEvent.click(within(card).getByRole("button", { name: /^Show more/ }));
}