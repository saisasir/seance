import { render, screen, within } from "@testing-library/react";
import { useState } from "react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SHOW_LESS, SHOW_MORE } from "@/lib/copy";
import { mockScreen } from "../../test/dom";
import { OpenCardContext, PREVIEW_HEIGHT_PX, Section } from "./Section";

// .kiro/specs/report-layout, Plan G: a long card shows a preview and a highlighted "Show more" that opens the card across
// the whole row. jsdom has no layout, so each test says how tall the content is.
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
});
function contentHeight(px: number) {
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => px });
}
const card = () => document.querySelector<HTMLElement>('[data-section="broke"]')!;
const longList = (
  <ul>
    <li>First thing that broke</li>
    <li>Second thing that broke</li>
  </ul>
);

describe("an expandable card", () => {
  it("shows a preview and a Show more button when the content is long, and keeps all the content in the page", () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    const button = within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(card().querySelector("[data-preview]")).not.toBeNull();
    // Cut off, not removed: the words are still in the page.
    expect(card().textContent).toContain("Second thing that broke");
  });
  it("switches the cut-off content off, so a keyboard never lands on a link nobody can see", () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    expect(card().querySelector("[data-preview]")?.hasAttribute("inert")).toBe(true);
  });
  it("opens across the whole row with Show more, and goes back with Show less", async () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    const user = userEvent.setup();
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    expect(card().getAttribute("data-wide")).toBe("true");
    // Was md:col-span-full. Plan G: an open card takes the whole row on a phone too.
    expect(card().className).toContain("col-span-full");
    expect(card().querySelector("[data-preview]")).toBeNull();
    const less = within(card()).getByRole("button", { name: new RegExp(SHOW_LESS) });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    await user.click(less);
    expect(card().getAttribute("data-wide")).toBeNull();
    expect(card().querySelector("[data-preview]")).not.toBeNull();
  });
  it("drops the column spans of the closed card when it opens, so a card that was one of three really takes the whole row", async () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    const user = userEvent.setup();
    render(
      <Section id="broke" title="What broke it" expandable className="md:col-span-2 xl:col-span-1">
        {longList}
      </Section>,
    );
    expect(card().className).toContain("xl:col-span-1");
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    // Was md:col-span-full. Plan G: an open card takes the whole row on a phone too.
    expect(card().className).toContain("col-span-full");
    expect(card().className).not.toContain("xl:col-span-1");
    expect(card().className).not.toContain("md:col-span-2");
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_LESS) }));
    expect(card().className).toContain("xl:col-span-1");
  });
  it("opens one card at a time: opening a second card closes the first", async () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    const user = userEvent.setup();
    function Report() {
      const [openId, setOpenId] = useState<string | null>(null);
      return (
        <OpenCardContext.Provider value={{ openId, setOpenId }}>
          <Section id="broke" title="What broke it" expandable>
            {longList}
          </Section>
          <Section id="steps" title="Resurrection steps" expandable>
            {longList}
          </Section>
          <Section id="forks" title="Living forks" expandable>
            {longList}
          </Section>
        </OpenCardContext.Provider>
      );
    }
    render(<Report />);
    const cardOf = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
    await user.click(within(cardOf("broke")).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    expect(cardOf("broke").getAttribute("data-wide")).toBe("true");
    await user.click(within(cardOf("steps")).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    expect(cardOf("steps").getAttribute("data-wide")).toBe("true");
    expect(cardOf("broke").getAttribute("data-wide")).toBeNull();
    expect(within(cardOf("broke")).getByRole("button", { name: new RegExp(SHOW_MORE) })).toBeTruthy();
    expect(cardOf("forks").getAttribute("data-wide")).toBeNull();
    await user.click(within(cardOf("steps")).getByRole("button", { name: new RegExp(SHOW_LESS) }));
    expect(document.querySelectorAll("[data-wide]")).toHaveLength(0);
  });
  it("keeps the Show less button after the card gets shorter by opening wide", async () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    const user = userEvent.setup();
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    // Wide, the same content is shorter than the preview height. The reader still gets the way back.
    contentHeight(PREVIEW_HEIGHT_PX - 100);
    expect(within(card()).getByRole("button", { name: new RegExp(SHOW_LESS) })).toBeTruthy();
    // Back at the narrow width the content is tall again, so Show more returns.
    contentHeight(PREVIEW_HEIGHT_PX + 200);
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_LESS) }));
    expect(within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) })).toBeTruthy();
  });
  it("shows no button and no cut when the content is short", () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX - 60);
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    expect(within(card()).queryByRole("button")).toBeNull();
    expect(card().querySelector("[data-preview]")).toBeNull();
  });
  it("shows no button when the content is only a little over the preview height", () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 8);
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    expect(within(card()).queryByRole("button")).toBeNull();
  });
  it("does nothing on a card that is not expandable, however long it is", () => {
    mockScreen({ phone: false });
    contentHeight(PREVIEW_HEIGHT_PX + 400);
    render(<Section id="broke" title="What broke it">{longList}</Section>);
    expect(within(card()).queryByRole("button")).toBeNull();
    expect(card().querySelector("[data-preview]")).toBeNull();
  });
  // Was "leaves a phone to the fold, with no preview and no Show more". Plan G: a phone has no fold, so a long card is cut
  // to a preview there too, and Show more opens it across the row.
  it("cuts a long card to a preview on a phone too, and Show more opens it", async () => {
    mockScreen({ phone: true });
    contentHeight(PREVIEW_HEIGHT_PX + 400);
    const user = userEvent.setup();
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    expect(card().querySelector("[data-preview]")).not.toBeNull();
    await user.click(within(card()).getByRole("button", { name: new RegExp(SHOW_MORE) }));
    expect(card().className).toContain("col-span-full");
  });
  it("renders everything uncut where there is no layout to measure (server and no JavaScript)", () => {
    mockScreen({ phone: false });
    render(<Section id="broke" title="What broke it" expandable>{longList}</Section>);
    expect(card().querySelector("[data-preview]")).toBeNull();
    expect(card().textContent).toContain("First thing that broke");
  });
});
