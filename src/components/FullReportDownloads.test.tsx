import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../test/dom";
import { reportFixture, vitalsOnlyReportFixture } from "../../test/fixtures";
import { downloadTextFile } from "./downloadFile";
import { FullReportDownloads } from "./ReportActions";

vi.mock("./downloadFile", () => ({ downloadTextFile: vi.fn() }));

describe("FullReportDownloads", () => {
  beforeEach(() => vi.mocked(downloadTextFile).mockClear());

  it("downloads REPORT.md, and says what is not in it", async () => {
    const user = userEvent.setup();
    render(<FullReportDownloads report={reportFixture()} />);
    await user.click(screen.getByRole("button", { name: "Download full report (.md)" }));
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("REPORT.md");
    expect(text).toContain("## Not in this file");
    expect((await screen.findByRole("status")).textContent).toContain("Sections that load later are not in it.");
  });

  it("downloads REPORT.json as JSON", async () => {
    const user = userEvent.setup();
    render(<FullReportDownloads report={reportFixture()} />);
    await user.click(screen.getByRole("button", { name: "Download full report (.json)" }));
    const [name, text, mime] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("REPORT.json");
    expect(mime).toContain("application/json");
    expect(() => JSON.parse(text)).not.toThrow();
  });

  it("still works when the AI step failed, because the numbers do not depend on it", async () => {
    const user = userEvent.setup();
    render(<FullReportDownloads report={vitalsOnlyReportFixture()} />);
    await user.click(screen.getByRole("button", { name: "Download full report (.md)" }));
    expect(vi.mocked(downloadTextFile).mock.calls[0]![1]).toContain("The written autopsy is unavailable");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<FullReportDownloads report={reportFixture()} />);
    await expectNoA11yViolations(container);
  });
});
