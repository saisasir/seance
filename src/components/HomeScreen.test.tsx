import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { HomeScreen } from "./HomeScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// .kiro/specs/dependency-checkup, Requirement 7.4: the home page has a plain link to /checkup.
describe("HomeScreen", () => {
  it("has a plain link to the dependency check-up", () => {
    render(<HomeScreen />);
    const link = screen.getByRole("link", { name: /dependency check-up/i });
    expect(link.getAttribute("href")).toBe("/checkup");
  });

  it("still has the case intake form", () => {
    render(<HomeScreen />);
    expect(screen.getByRole("heading", { level: 2, name: "Open a case" })).toBeTruthy();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<HomeScreen />);
    await expectNoA11yViolations(container);
  });
});