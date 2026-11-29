import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  // Real timers first: React's cleanup must not wait on a faked scheduler.
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});
