import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { SAVE_FAILED_MESSAGE, ThemeToggle } from "./ThemeToggle";

const html = document.documentElement;
const getSwitch = () => screen.getByRole("switch", { name: "Dark mode" });

beforeEach(() => {
  delete html.dataset.theme;
  html.removeAttribute("style");
  window.localStorage.clear();
});

afterEach(() => {
  delete html.dataset.theme;
  html.removeAttribute("style");
  window.localStorage.clear();
});

describe("ThemeToggle", () => {
  it("is a labeled switch that starts off in the light theme", () => {
    render(<ThemeToggle />);
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
  });

  it("starts on when the page is already dark, as the head script leaves it for a dark visitor", () => {
    html.dataset.theme = "dark";
    render(<ThemeToggle />);
    expect(getSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("turns the dark theme on and off with a click, and says so to screen readers", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    await user.click(getSwitch());
    expect(html.dataset.theme).toBe("dark");
    expect(getSwitch().getAttribute("aria-checked")).toBe("true");

    await user.click(getSwitch());
    expect(html.dataset.theme).toBe("light");
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
  });

  it("works from the keyboard with Space and Enter", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.tab();
    expect(document.activeElement).toBe(getSwitch());
    await user.keyboard(" ");
    expect(html.dataset.theme).toBe("dark");
    await user.keyboard("{Enter}");
    expect(html.dataset.theme).toBe("light");
  });

  it("remembers the choice in the visitor's own browser", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(getSwitch());
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    await user.click(getSwitch());
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("follows a change made elsewhere, such as another toggle on the page", () => {
    render(<ThemeToggle />);
    act(() => {
      html.dataset.theme = "dark";
    });
    return vi.waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));
  });

  it("shows no message while saving works", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(getSwitch());
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("still switches, and says what happened and what to do, when the browser refuses to save", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(getSwitch());

    expect(html.dataset.theme).toBe("dark");
    const notice = screen.getByRole("status").textContent ?? "";
    expect(notice).toBe(SAVE_FAILED_MESSAGE);
    expect(notice).toMatch(/refused to save/);
    expect(notice).toMatch(/Allow site storage/);
    vi.restoreAllMocks();
  });

  it("clears the message once saving works again", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(getSwitch());
    expect(screen.getByRole("status").textContent).toBe(SAVE_FAILED_MESSAGE);
    await user.click(getSwitch());
    expect(screen.getByRole("status").textContent).toBe("");
    spy.mockRestore();
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<ThemeToggle />);
    await expectNoA11yViolations(container);
  });
});
