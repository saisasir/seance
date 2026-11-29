import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportFixture } from "../../test/fixtures";
import { DOWNLOAD_UNAVAILABLE } from "@/lib/copy";
import { DownloadButton, DownloadUnavailable, ShareButton } from "./ReportActions";

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe("ShareButton", () => {
  it("copies the report URL, which holds the repo, and says so", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareButton owner="vercel" repo="next.js" />);

    await user.click(screen.getByRole("button", { name: "Copy share link" }));

    expect(writeText).toHaveBeenCalledExactlyOnceWith(`${window.location.origin}/report/vercel/next.js`);
    expect(screen.getByRole("status").textContent).toContain("Link copied.");
  });

  it("tells the user what to do when the clipboard refuses", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<ShareButton owner="a" repo="b" />);

    await user.click(screen.getByRole("button", { name: "Copy share link" }));
    expect(screen.getByRole("status").textContent).toContain("Copy the link from your address bar instead.");
  });

  it("tells the user the same when there is no clipboard API", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(<ShareButton owner="a" repo="b" />);

    await user.click(screen.getByRole("button", { name: "Copy share link" }));
    expect(screen.getByRole("status").textContent).toContain("address bar");
  });

  it("keeps an empty live region ready before anything happens", () => {
    render(<ShareButton owner="a" repo="b" />);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("DownloadButton", () => {
  let blobs: Blob[];
  let downloads: string[];

  beforeEach(() => {
    blobs = [];
    downloads = [];
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      blobs.push(blob as Blob);
      return "blob:fake";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // signal-depth: the button takes the autopsy separately, because a report can have none.
  const autopsyOf = (report: ReturnType<typeof reportFixture>) => {
    if (!report.autopsy) throw new Error("fixture has no autopsy");
    return report.autopsy;
  };

  it("downloads RESURRECT.md with one checklist line per step", async () => {
    const report = reportFixture();
    render(<DownloadButton report={report} autopsy={autopsyOf(report)} />);

    await userEvent.click(screen.getByRole("button", { name: "Download RESURRECT.md" }));

    expect(downloads).toEqual(["RESURRECT.md"]);
    expect(blobs).toHaveLength(1);
    expect(blobs[0]?.type).toContain("text/markdown");
    const text = await readBlob(blobs[0]!);
    expect(text).toContain("# Resurrecting acme/widget");
    expect(text).toContain("Repository: https://github.com/acme/widget");
    // Was 75/100. signal-depth's seven-part score gives the fixture 72.
    expect(text).toContain("Revival Score: 72/100 (Easy to revive)");
    expect(text.split("\n").filter((l) => l.startsWith("- [ ] "))).toEqual(
      autopsyOf(report).resurrectionSteps.map((s) => `- [ ] ${s}`),
    );
    expect(screen.getByRole("status").textContent).toContain("Download started");
  });

  it("leaves no stray link in the page", async () => {
    const report = reportFixture();
    render(<DownloadButton report={report} autopsy={autopsyOf(report)} />);
    await userEvent.click(screen.getByRole("button", { name: "Download RESURRECT.md" }));
    expect(document.querySelectorAll("a[download]")).toHaveLength(0);
  });
});

describe("DownloadUnavailable (signal-depth)", () => {
  it("shows a disabled button that says why and what to do", async () => {
    render(<DownloadUnavailable />);
    const button = screen.getByRole("button", { name: "Download RESURRECT.md" });
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-describedby")).toBe("download-unavailable");
    expect(document.getElementById("download-unavailable")?.textContent).toBe(DOWNLOAD_UNAVAILABLE);
  });
});
