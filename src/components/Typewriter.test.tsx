import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { advance, mockReducedMotion, useFakeTimers } from "../../test/dom";
import { Typewriter } from "./Typewriter";

const TEXT = "The maintainers moved on. Issues piled up and nobody answered them.";

/** The partial text that sighted users see, without the caret. */
const visible = () => (document.querySelector('[aria-hidden="true"]')?.textContent ?? "").replace("▍", "");

describe("Typewriter", () => {
  it("shows the full text at once when reduced motion is on, with no timers", () => {
    mockReducedMotion(true);
    useFakeTimers();
    const { container } = render(<Typewriter text={TEXT} />);
    expect(container.textContent).toBe(TEXT);
    expect(screen.getAllByText(TEXT)).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reveals the text gradually, then shows all of it", () => {
    mockReducedMotion(false);
    useFakeTimers();
    render(<Typewriter text={TEXT} />);
    expect(visible()).toBe("");

    advance(25 * 10);
    const partial = visible();
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(TEXT.length);
    expect(TEXT.startsWith(partial)).toBe(true);

    advance(4000);
    expect(visible()).toBe(TEXT);
    expect(document.querySelector('[aria-hidden="true"]')?.textContent).toBe(TEXT);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("finishes a long text within about 3 seconds", () => {
    mockReducedMotion(false);
    useFakeTimers();
    const long = "word ".repeat(200);
    render(<Typewriter text={long} />);
    advance(3100);
    expect(visible()).toBe(long);
  });

  it("gives screen readers the full text immediately and hides the partial text", () => {
    mockReducedMotion(false);
    useFakeTimers();
    render(<Typewriter text={TEXT} />);
    const full = screen.getByText(TEXT);
    expect(full.className).toContain("sr-only");
    expect(full.closest("[aria-hidden]")).toBeNull();
    expect(document.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });

  it("handles empty text", () => {
    mockReducedMotion(false);
    const { container } = render(<Typewriter text="" />);
    expect(container.textContent).toBe("");
  });
});
