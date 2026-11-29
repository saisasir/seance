import { render, screen } from "@testing-library/react";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, mockReducedMotion } from "../../test/dom";
import { labelFor } from "@/lib/score";
import { clampScore, Gauge, GAUGE_TOTAL } from "./Gauge";

const valueText = () => screen.getByTestId("gauge-value").textContent;

describe("Gauge", () => {
  it("shows the score as text with its label", () => {
    render(<Gauge score={85} label="Easy to revive" />);
    expect(valueText()).toBe("85");
    expect(screen.getByTestId("gauge-label").textContent).toBe("Easy to revive");
  });

  it("lets a screen reader read the value and the scale", () => {
    render(<Gauge score={42} label="Hard but possible" />);
    expect(screen.getByRole("img", { name: "Revival Score gauge" })).toBeTruthy();
    // Text content of the figure: the number, then the hidden "out of 100".
    expect(screen.getByTestId("gauge").textContent).toContain("42");
    expect(screen.getByText("out of 100", { exact: false }).className).toContain("sr-only");
  });

  it("draws the arc in proportion to the score", () => {
    const arcFor = (score: number) => {
      const { container, unmount } = render(<Gauge score={score} label="x" />);
      const fill = container.querySelectorAll("path")[1];
      const offset = Number(fill?.getAttribute("stroke-dashoffset"));
      unmount();
      return offset;
    };
    expect(arcFor(0)).toBeCloseTo(GAUGE_TOTAL);
    expect(arcFor(50)).toBeCloseTo(GAUGE_TOTAL / 2);
    expect(arcFor(100)).toBeCloseTo(0);
  });

  it("keeps out-of-range or odd input on the 0-100 scale", () => {
    expect([-5, 0, 49.6, 100, 250, Number.NaN, Number.POSITIVE_INFINITY].map(clampScore)).toEqual([0, 0, 50, 100, 100, 0, 0]);
  });

  it("stamps the label with an animation, unless reduced motion is on", () => {
    mockReducedMotion(false);
    render(<Gauge score={10} label="Let it rest" />);
    // motion-safe: means the browser applies the animation only when reduced motion is NOT requested.
    expect(screen.getByTestId("gauge-label").className).toContain("motion-safe:animate-stamp");
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<Gauge score={85} label="Easy to revive" />);
    await expectNoA11yViolations(container);
  });
});

describe("Gauge property", () => {
  it("renders a text value equal to the score, for any score from 0 to 100", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (score) => {
        const { unmount } = render(<Gauge score={score} label={labelFor(score)} />);
        try {
          expect(valueText()).toBe(String(score));
          expect(screen.getByTestId("gauge-label").textContent).toBe(labelFor(score));
        } finally {
          unmount();
        }
      }),
    );
  });
});
