import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, mockReducedMotion } from "../../test/dom";
import { reportFixture, vitalsOnlyReportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";
import { Tombstone } from "./Tombstone";

const YEARS = "2015 – 2026";

describe("Tombstone", () => {
  it("is an image with a label that names the repo and the years", () => {
    render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    const image = screen.getByRole("img", { name: `Tombstone for acme/widget, ${YEARS}` });
    expect(image).toBe(screen.getByTestId("tombstone"));
    expect(image.tagName.toLowerCase()).toBe("svg");
  });

  it("holds no text, so the repo name and years are not read twice", () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("text, title, desc")).toBeNull();
  });

  it("cannot take focus, and holds nothing interactive", () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    expect(container.querySelector("svg")?.getAttribute("focusable")).toBe("false");
    expect(container.querySelector("a, button, input, [tabindex]")).toBeNull();
  });

  it("uses only theme colors: stone in ink, carving in the card color, no fixed colors", () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    const html = container.innerHTML;
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(|hsl\(/);
    expect(html).toContain("fill-ink");
    expect(html).toContain("fill-paper-light");
    // Nothing is drawn in a color that is not one of the two pair checked for contrast in palette.test.ts.
    const colorClasses = [...html.matchAll(/class="([^"]*)"/g)]
      .flatMap((m) => (m[1] ?? "").split(/\s+/))
      .filter((c) => /^(fill|stroke)-/.test(c));
    expect(new Set(colorClasses)).toEqual(new Set(["fill-ink", "fill-paper-light", "stroke-paper-light"]));
  });

  it("animates only for people who have not asked for reduced motion", () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    const classes = (container.querySelector("svg")?.getAttribute("class") ?? "").split(/\s+/);
    expect(classes).toContain("motion-safe:animate-settle");
    // A bare animate- class would run for everyone.
    expect(classes.filter((c) => /(^|:)animate-/.test(c) && !c.startsWith("motion-safe:"))).toEqual([]);
  });

  it("passes extra classes through", () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} className="mx-auto" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("mx-auto");
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<Tombstone owner="acme" repo="widget" years={YEARS} />);
    await expectNoA11yViolations(container);
  });
});

describe("Tombstone in the certificate header", () => {
  const header = () => document.querySelector<HTMLElement>('[data-section="header"]')!;
  const renderReport = (report: Parameters<typeof DeathCertificate>[0]["report"]) => {
    mockReducedMotion(true);
    return render(<DeathCertificate report={report} />);
  };

  it("shows on a dead report, labeled with the repo and the same years the header shows", () => {
    renderReport(reportFixture({ status: "dead" }));
    const image = within(header()).getByRole("img", { name: `Tombstone for acme/widget, ${YEARS}` });
    expect(image).toBe(within(header()).getByTestId("tombstone"));
    expect(header().textContent).toContain(YEARS);
  });

  it("sits above the title, outside the heading, so the heading text stays exactly the same", () => {
    renderReport(reportFixture({ status: "dead" }));
    const title = within(header()).getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Death Certificateacme/widget");
    expect(title.contains(screen.getByTestId("tombstone"))).toBe(false);
    expect(screen.getByTestId("tombstone").compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows exactly one tombstone", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(screen.getAllByTestId("tombstone")).toHaveLength(1);
  });

  it.each(["complete", "alive"] as const)("does not show on a %s report", (status) => {
    renderReport(reportFixture({ status }));
    expect(screen.queryByTestId("tombstone")).toBeNull();
    expect(screen.queryByRole("img", { name: /Tombstone/ })).toBeNull();
  });

  it("shows on a dead report that has no coroner's notes, because the status decides, not the AI", () => {
    renderReport(vitalsOnlyReportFixture({ status: "dead", statusReasons: ["Dead for a reason."] }, "QUOTA"));
    expect(screen.getByTestId("tombstone")).toBeTruthy();
  });

  it("leaves the status badge, the evidence badge, and the reasons as they were", () => {
    renderReport(reportFixture({ status: "dead" }));
    expect(screen.getByTestId("status-badge").textContent).toBe("Status: Dead");
    expect(screen.getByTestId("evidence-strength").textContent).toMatch(/^Evidence: (high|medium|low)$/);
    expect(screen.getByTestId("status-reasons").tagName.toLowerCase()).toBe("ul");
  });

  it("has no automated accessibility violations on a dead report", async () => {
    const { container } = renderReport(reportFixture({ status: "dead" }));
    await expectNoA11yViolations(container);
  });
});
