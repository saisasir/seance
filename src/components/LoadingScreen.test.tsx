import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { advance, expectNoA11yViolations, mockReducedMotion, useFakeTimers } from "../../test/dom";
import { LOADING_ANNOUNCEMENT, LOADING_MESSAGES } from "@/lib/copy";
import { LOADING_ROTATE_MS, LoadingScreen } from "./LoadingScreen";

const message = () => screen.getByTestId("loading-message").textContent;

describe("LoadingScreen", () => {
  it("has at least 4 messages and starts with the steering-file example", () => {
    expect(LOADING_MESSAGES.length).toBeGreaterThanOrEqual(4);
    expect(LOADING_MESSAGES[0]).toBe("Summoning the spirit...");
    expect(new Set(LOADING_MESSAGES).size).toBe(LOADING_MESSAGES.length);
  });

  it("rotates through every message and wraps around", () => {
    mockReducedMotion(false);
    useFakeTimers();
    render(<LoadingScreen />);

    const seen = [message()];
    for (let i = 1; i < LOADING_MESSAGES.length; i++) {
      advance(LOADING_ROTATE_MS);
      seen.push(message());
    }
    expect(seen).toEqual([...LOADING_MESSAGES]);

    advance(LOADING_ROTATE_MS);
    expect(message()).toBe(LOADING_MESSAGES[0]);
  });

  it("shows one message and starts no timer when reduced motion is on", () => {
    mockReducedMotion(true);
    useFakeTimers();
    render(<LoadingScreen />);
    expect(vi.getTimerCount()).toBe(0);
    advance(LOADING_ROTATE_MS * 10);
    expect(message()).toBe(LOADING_MESSAGES[0]);
  });

  it("does not animate the ghost when reduced motion is on, via motion-safe", () => {
    mockReducedMotion(true);
    const { container } = render(<LoadingScreen />);
    const ghost = container.querySelector("svg");
    expect(ghost?.getAttribute("class")).toContain("motion-safe:animate-float");
    expect(ghost?.getAttribute("class")).not.toMatch(/(^|\s)animate-float/);
  });

  it("announces one fixed message in a polite live region, and hides the rotating text", () => {
    mockReducedMotion(false);
    render(<LoadingScreen />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toBe(LOADING_ANNOUNCEMENT);
    expect(screen.getByTestId("loading-message").getAttribute("aria-hidden")).toBe("true");
  });

  it("stops rotating when it unmounts", () => {
    mockReducedMotion(false);
    useFakeTimers();
    const { unmount } = render(<LoadingScreen />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("has no automated accessibility violations", async () => {
    mockReducedMotion(false);
    const { container } = render(<LoadingScreen />);
    await expectNoA11yViolations(container);
  });
});
