import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { EMPTY_URL_MESSAGE } from "@/lib/copy";
import { messageFor } from "@/lib/errors";
import { EXAMPLE_GRAVES } from "@/lib/examples";
import { HomeForm } from "./HomeForm";

function setup() {
  const onSummon = vi.fn();
  const user = userEvent.setup();
  const view = render(<HomeForm onSummon={onSummon} />);
  const input = screen.getByRole("textbox", { name: "GitHub repository URL" });
  return { onSummon, user, input, ...view };
}

describe("HomeForm", () => {
  it("has one labeled URL field, a Summon button, and 3 example buttons", () => {
    setup();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Summon" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Try a famous grave" })).toBeTruthy();
    expect(EXAMPLE_GRAVES).toHaveLength(3);
    for (const g of EXAMPLE_GRAVES) {
      expect(screen.getByRole("button", { name: new RegExp(`${g.owner}/${g.repo}`) })).toBeTruthy();
    }
  });

  it("summons with the parsed owner and repo for a valid URL", async () => {
    const { user, input, onSummon } = setup();
    await user.type(input, "https://www.github.com/vercel/next.js.git/tree/canary");
    await user.click(screen.getByRole("button", { name: "Summon" }));
    expect(onSummon).toHaveBeenCalledExactlyOnceWith({ owner: "vercel", repo: "next.js" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("submits with the Enter key", async () => {
    const { user, input, onSummon } = setup();
    await user.type(input, "https://github.com/atom/atom{Enter}");
    expect(onSummon).toHaveBeenCalledExactlyOnceWith({ owner: "atom", repo: "atom" });
  });

  it.each([
    ["https://gitlab.com/a/b", messageFor("INVALID_URL", "NOT_GITHUB")],
    ["https://github.com/only-owner", messageFor("INVALID_URL", "MISSING_PARTS")],
    ["https://github.com/own er/repo", messageFor("INVALID_URL", "UNSAFE_CHARACTERS")],
    ["javascript:alert(1)", messageFor("INVALID_URL", "UNSAFE_CHARACTERS")],
  ])("shows the server's message inline for %s and does not navigate", async (text, message) => {
    const { user, input, onSummon } = setup();
    await user.type(input, text);
    await user.click(screen.getByRole("button", { name: "Summon" }));

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(message);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
    expect(document.activeElement).toBe(input);
    expect(onSummon).not.toHaveBeenCalled();
  });

  it("asks for a URL when the field is empty or only spaces", async () => {
    const { user, input, onSummon } = setup();
    await user.click(screen.getByRole("button", { name: "Summon" }));
    expect(screen.getByRole("alert").textContent).toContain(EMPTY_URL_MESSAGE);

    await user.type(input, "   ");
    await user.click(screen.getByRole("button", { name: "Summon" }));
    expect(screen.getByRole("alert").textContent).toContain(EMPTY_URL_MESSAGE);
    expect(onSummon).not.toHaveBeenCalled();
  });

  it("clears the error when the user types", async () => {
    const { user, input } = setup();
    await user.type(input, "nope");
    await user.click(screen.getByRole("button", { name: "Summon" }));
    expect(screen.getByRole("alert")).toBeTruthy();

    await user.type(input, "!");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it.each(EXAMPLE_GRAVES.map((g) => [`${g.owner}/${g.repo}`, g] as const))(
    "fills the field and focuses it when you pick %s",
    async (_name, grave) => {
      const { user, input, onSummon } = setup();
      await user.type(input, "bad");
      await user.click(screen.getByRole("button", { name: "Summon" }));
      await user.click(screen.getByRole("button", { name: new RegExp(`${grave.owner}/${grave.repo}`) }));

      expect((input as HTMLInputElement).value).toBe(`https://github.com/${grave.owner}/${grave.repo}`);
      expect(document.activeElement).toBe(input);
      expect(screen.queryByRole("alert")).toBeNull();

      await user.click(screen.getByRole("button", { name: "Summon" }));
      expect(onSummon).toHaveBeenCalledExactlyOnceWith({ owner: grave.owner, repo: grave.repo });
    },
  );

  it("can be used with the keyboard alone, in reading order", async () => {
    const { user, input } = setup();
    await user.tab();
    expect(document.activeElement).toBe(input);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Summon" }));
    for (const g of EXAMPLE_GRAVES) {
      await user.tab();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: new RegExp(`${g.owner}/${g.repo}`) }));
    }
  });

  it("has no automated accessibility violations, with or without an error", async () => {
    const { user, input, container } = setup();
    await expectNoA11yViolations(container);
    await user.type(input, "nope");
    await user.click(screen.getByRole("button", { name: "Summon" }));
    await expectNoA11yViolations(container);
  });
});
