import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { AI_REASON_COPY, ERROR_COPY, type UiErrorCode } from "@/lib/copy";
import { AI_FAILURE_REASONS, ERROR_CODES } from "@/lib/errors";
import { ErrorScreen } from "./ErrorScreen";

const ALL_CODES: UiErrorCode[] = [...ERROR_CODES, "OFFLINE"];
const REQUIRED: [string, UiErrorCode][] = [
  ["invalid URL", "INVALID_URL"],
  ["not found or private", "REPO_NOT_FOUND"],
  ["rate limited by GitHub", "GITHUB_RATE_LIMITED"],
  ["rate limited by us", "RATE_LIMITED"],
  ["AI failed", "AI_FAILED"],
  ["network (GitHub)", "NETWORK_ERROR"],
  ["network (browser)", "OFFLINE"],
];

function setup(code: UiErrorCode) {
  const onRetry = vi.fn();
  const onHome = vi.fn();
  const view = render(<ErrorScreen code={code} onRetry={onRetry} onHome={onHome} />);
  return { onRetry, onHome, ...view };
}

describe("ErrorScreen", () => {
  it.each(REQUIRED)("%s: shows a headline, what happened, a next step, and a Try again button", (_name, code) => {
    setup(code);
    const copy = ERROR_COPY[code];
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(copy.headline);
    expect(screen.getByText(copy.happened)).toBeTruthy();
    expect(screen.getByText(copy.nextStep, { exact: false }).textContent).toContain("Next step:");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("covers every error code the API can return, plus OFFLINE", () => {
    expect(Object.keys(ERROR_COPY).sort()).toEqual([...ALL_CODES].sort());
    for (const code of ALL_CODES) {
      const copy = ERROR_COPY[code];
      expect(copy.headline.trim().length).toBeGreaterThan(0);
      expect(copy.happened.trim().length).toBeGreaterThan(0);
      expect(copy.nextStep.trim().length).toBeGreaterThan(0);
    }
  });

  it("announces itself as an alert and moves focus to the headline", () => {
    setup("RATE_LIMITED");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("uses the coroner voice from the steering file for the rate limit and not found screens", () => {
    setup("RATE_LIMITED");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("The spirits are overwhelmed.");
    expect(screen.getByText(/Wait a minute, then ring again\./)).toBeTruthy();
  });

  it.each(ALL_CODES.filter((c) => ERROR_COPY[c].retry === "refetch"))("%s: Try again asks the API again", async (code) => {
    const { onRetry, onHome } = setup(code);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onHome).not.toHaveBeenCalled();
  });

  it.each(ALL_CODES.filter((c) => ERROR_COPY[c].retry === "home"))(
    "%s: Try again goes home, because asking the same thing again cannot help",
    async (code) => {
      const { onRetry, onHome } = setup(code);
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(onHome).toHaveBeenCalledTimes(1);
      expect(onRetry).not.toHaveBeenCalled();
    },
  );

  it("only sends the unfixable codes home", () => {
    const home = ALL_CODES.filter((c) => ERROR_COPY[c].retry === "home").sort();
    expect(home).toEqual(["DAILY_LIMIT", "INVALID_REQUEST", "INVALID_URL", "REPO_NOT_FOUND"]);
  });

  it("can press Try again with the keyboard", async () => {
    const user = userEvent.setup();
    const { onRetry } = setup("AI_FAILED");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Try again" }));
    await user.keyboard("{Enter}");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it.each(ALL_CODES)("%s: has no automated accessibility violations", async (code) => {
    const { container } = setup(code);
    await expectNoA11yViolations(container);
  });
});

describe("AI_FAILED with a reason (signal-depth)", () => {
  it.each(AI_FAILURE_REASONS)("%s: shows its own headline, what happened, and the next step", (reason) => {
    const onRetry = vi.fn();
    const onHome = vi.fn();
    render(<ErrorScreen code="AI_FAILED" aiReason={reason} onRetry={onRetry} onHome={onHome} />);
    const copy = AI_REASON_COPY[reason];
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(copy.headline);
    expect(screen.getByText(copy.happened)).toBeTruthy();
    expect(screen.getByText(copy.nextStep)).toBeTruthy();
    expect(document.querySelector(`[data-ai-reason="${reason}"]`)).toBeTruthy();
  });

  it("sends KEY_MISSING and BILLING home, because only the site owner can fix them", async () => {
    for (const reason of ["KEY_MISSING", "BILLING"] as const) {
      const onRetry = vi.fn();
      const onHome = vi.fn();
      const { unmount } = render(<ErrorScreen code="AI_FAILED" aiReason={reason} onRetry={onRetry} onHome={onHome} />);
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(onHome).toHaveBeenCalledTimes(1);
      expect(onRetry).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("falls back to the plain AI_FAILED copy without a reason", () => {
    render(<ErrorScreen code="AI_FAILED" onRetry={vi.fn()} onHome={vi.fn()} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ERROR_COPY.AI_FAILED.headline);
  });
});
