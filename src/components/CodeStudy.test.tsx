import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MONOREPO_FILES, MONOREPO_TREE, runStudy, studyFixture } from "../../test/codeStudyFixtures";
import { expectNoA11yViolations } from "../../test/dom";
import type { CodeStudyReport } from "@/lib/codeStudy";
import { err, ok } from "@/lib/result";
import { CODE_STUDY_COPY, CodeStudy } from "./CodeStudy";

describe("CodeStudy", () => {
  it("shows the coverage, each entry point with whether it was read, and the download button", async () => {
    const { report } = studyFixture();
    render(<CodeStudy load={vi.fn(async () => ok(report))} />);
    expect(await screen.findByTestId("code-study-coverage")).toBeTruthy();
    expect(screen.getByTestId("code-study-coverage").textContent).toBe("Read 6 of 11 files.");
    const entries = screen.getByTestId("code-study-entries").textContent ?? "";
    expect(entries).toContain("src/index.ts: confirmed, read");
    expect(entries).toContain("dist/cli.js: confirmed, not read");
    expect(screen.getByRole("button", { name: CODE_STUDY_COPY.download })).toBeTruthy();
  });

  it("says so when GitHub did not return the file list", async () => {
    const { report } = studyFixture();
    const unavailable: CodeStudyReport = { ...report, status: "unavailable", complete: false };
    render(<CodeStudy load={vi.fn(async () => ok(unavailable))} />);
    expect(await screen.findByText(CODE_STUDY_COPY.unavailable)).toBeTruthy();
  });

  it("says what to do when the section fails to load, and says nothing was requested when there is no loader", async () => {
    const { unmount } = render(<CodeStudy load={vi.fn(async () => err({ code: "INTERNAL_ERROR" as const }))} />);
    expect(await screen.findByText(CODE_STUDY_COPY.failed)).toBeTruthy();
    unmount();
    render(<CodeStudy load={undefined} />);
    expect(screen.getByText(CODE_STUDY_COPY.notRequested)).toBeTruthy();
  });

  it("has no accessibility violations once the study is shown", async () => {
    const { report } = studyFixture();
    const { container } = render(<CodeStudy load={vi.fn(async () => ok(report))} />);
    await screen.findByTestId("code-study");
    await expectNoA11yViolations(container);
  });
});

describe("CodeStudy deeper studies", () => {
  const more = (mode: "standard" | "deep" | "extensive" = "deep") =>
    vi.fn(async (_asked: "deep" | "extensive", _signal: AbortSignal) => ok(studyFixture({ mode }).report));

  it("offers Deep and Extensive on a Standard study, and shows the deeper study when one is asked for", async () => {
    const { report } = studyFixture();
    const loadMore = more("deep");
    render(<CodeStudy load={vi.fn(async () => ok(report))} loadMore={loadMore} />);
    expect(await screen.findByTestId("code-study-mode")).toBeTruthy();
    expect(screen.getByTestId("code-study-mode").textContent).toContain("Mode: Standard, up to 12 files.");
    expect(screen.getByText(CODE_STUDY_COPY.moreNote)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: CODE_STUDY_COPY.deeper("deep") }));
    await waitFor(() => expect(screen.getByTestId("code-study-mode").textContent).toContain("Mode: Deep, up to 30 files."));
    expect(loadMore).toHaveBeenCalledTimes(1);
    expect(loadMore.mock.calls[0]?.[0]).toBe("deep");
    // Deep is done, so only Extensive is offered.
    expect(screen.queryByRole("button", { name: CODE_STUDY_COPY.deeper("deep") })).toBeNull();
    expect(screen.getByRole("button", { name: CODE_STUDY_COPY.deeper("extensive") })).toBeTruthy();
  });

  it("offers nothing more after an Extensive study, and nothing when there is no loader", async () => {
    const extensive = studyFixture({ mode: "extensive" }).report;
    const { unmount } = render(<CodeStudy load={vi.fn(async () => ok(extensive))} loadMore={more("extensive")} />);
    await screen.findByTestId("code-study");
    expect(screen.queryByRole("button", { name: /Study/ })).toBeNull();
    expect(screen.queryByText(CODE_STUDY_COPY.moreNote)).toBeNull();
    unmount();

    const { report } = studyFixture();
    render(<CodeStudy load={vi.fn(async () => ok(report))} />);
    await screen.findByTestId("code-study");
    expect(screen.queryByRole("button", { name: /Study/ })).toBeNull();
  });

  it("says what to do when the deeper study fails, and keeps showing the study it has", async () => {
    const { report } = studyFixture();
    const loadMore = vi.fn(async () => err({ code: "RATE_LIMITED" as const }));
    render(<CodeStudy load={vi.fn(async () => ok(report))} loadMore={loadMore} />);
    await screen.findByTestId("code-study");
    fireEvent.click(screen.getByRole("button", { name: CODE_STUDY_COPY.deeper("deep") }));
    expect((await screen.findByRole("alert")).textContent).toBe(CODE_STUDY_COPY.moreFailed);
    expect(screen.getByTestId("code-study-mode").textContent).toContain("Mode: Standard");
    // The buttons come back, so the reader can try again.
    expect(screen.getByRole("button", { name: CODE_STUDY_COPY.deeper("deep") })).toHaveProperty("disabled", false);
  });

  it("shows the workspace packages and the architecture lines", async () => {
    const { report } = runStudy({ tree: MONOREPO_TREE, files: MONOREPO_FILES });
    render(<CodeStudy load={vi.fn(async () => ok(report))} />);
    expect((await screen.findByTestId("code-study-packages")).textContent).toBe("Workspace packages: 3 found, 3 manifests read.");
    expect(screen.getByTestId("code-study-layers").textContent).toContain("Tests");
    expect(screen.getByTestId("code-study-entries").textContent).toContain("(package packages/core)");
  });

  it("has no accessibility violations with the buttons shown", async () => {
    const { report } = studyFixture();
    const { container } = render(<CodeStudy load={vi.fn(async () => ok(report))} loadMore={more("deep")} />);
    await screen.findByTestId("code-study");
    await expectNoA11yViolations(container);
  });
});
