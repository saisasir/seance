import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { Bat, Cobweb, HalloweenScenery, Moon, Pumpkin, PumpkinPatch } from "./Halloween";

const FOCUSABLE = "a, button, input, select, textarea, [tabindex]";

describe("Halloween objects", () => {
  it.each([
    ["Pumpkin", <Pumpkin key="p" />],
    ["jack-o-lantern", <Pumpkin key="j" face />],
    ["Bat", <Bat key="b" />],
    ["Moon", <Moon key="m" />],
    ["Cobweb", <Cobweb key="c" />],
  ])("%s is decoration: hidden from screen readers, unfocusable, and wordless", (_name, element) => {
    const { container } = render(element);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("focusable")).toBe("false");
    expect(container.textContent).toBe("");
    expect(container.querySelector("title, desc")).toBeNull();
  });

  it("carves a glowing face only into the jack-o-lantern", () => {
    const plain = render(<Pumpkin />).container;
    const carved = render(<Pumpkin face />).container;
    expect(plain.querySelector(".animate-flicker")).toBeNull();
    expect(carved.querySelector(".animate-flicker")).not.toBeNull();
  });

  it("draws the cobweb with five spokes and three rings of four arcs", () => {
    const { container } = render(<Cobweb />);
    const d = container.querySelector("path")?.getAttribute("d") ?? "";
    expect(d.match(/L/g)).toHaveLength(5);
    expect(d.match(/Q/g)).toHaveLength(12);
    expect(d).not.toMatch(/NaN|undefined/);
  });

  it("uses the Halloween colors from the theme, not hard-coded ones", () => {
    const { container } = render(
      <>
        <Pumpkin face />
        <Bat />
        <Moon />
        <Cobweb />
      </>,
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    expect(container.innerHTML).toMatch(/fill-pumpkin/);
    expect(container.innerHTML).toMatch(/fill-violet/);
    expect(container.innerHTML).toMatch(/fill-moon/);
  });
});

describe("HalloweenScenery", () => {
  it("is one hidden, click-through layer that shows only in dark mode", () => {
    const { container } = render(<HalloweenScenery />);
    const layer = container.firstElementChild as HTMLElement;
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(layer.className).toContain("pointer-events-none");
    expect(layer.className).toContain("hidden");
    expect(layer.className).toContain("dark:block");
    expect(layer.querySelector(FOCUSABLE)).toBeNull();
  });

  it("holds cobwebs, bats, a moon, and pumpkins", () => {
    const { container } = render(<HalloweenScenery />);
    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(8);
    expect(container.innerHTML).toMatch(/fill-moon/);
    expect(container.innerHTML).toMatch(/fill-pumpkin/);
    expect(container.innerHTML).toMatch(/fill-violet/);
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<HalloweenScenery />);
    await expectNoA11yViolations(container);
  });
});

describe("PumpkinPatch", () => {
  it("is a hidden row of three pumpkins that shows only in dark mode", () => {
    const { container } = render(<PumpkinPatch className="mt-8" />);
    const row = container.firstElementChild as HTMLElement;
    expect(row.getAttribute("aria-hidden")).toBe("true");
    expect(row.className).toContain("hidden");
    expect(row.className).toContain("dark:flex");
    expect(row.className).toContain("mt-8");
    expect(row.querySelectorAll("svg")).toHaveLength(3);
  });
});
