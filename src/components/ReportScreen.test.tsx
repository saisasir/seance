import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { ReportScreen } from "./ReportScreen";

const replace = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("./ReportView", () => ({
  ReportView: ({ owner, repo, onHome }: { owner: string; repo: string; onHome: () => void }) => (
    <div data-testid="report-view">
      {owner}/{repo}
      <button type="button" onClick={onHome}>
        Simulate terminal error
      </button>
    </div>
  ),
}));

describe("ReportScreen", () => {
  it("always shows a clear route back to the input page", () => {
    render(<ReportScreen owner="acme" repo="widget" />);
    const link = screen.getByRole("link", { name: "Back to Séance" });
    expect(link.getAttribute("href")).toBe("/");
    expect(screen.getByRole("navigation", { name: "Report navigation" }).contains(link)).toBe(true);
    expect(screen.getByLabelText("Report for acme/widget")).toBeTruthy();
  });

  it("replaces the report route when a terminal error sends the user home", async () => {
    render(<ReportScreen owner="acme" repo="widget" />);
    screen.getByRole("button", { name: "Simulate terminal error" }).click();
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("has no automated accessibility violations", async () => {
    const { container } = render(<ReportScreen owner="acme" repo="widget" />);
    await expectNoA11yViolations(container);
  });
});
