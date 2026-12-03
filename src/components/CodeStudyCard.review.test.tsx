import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { studyFixture } from "../../test/codeStudyFixtures";
import { ok } from "@/lib/result";
import { CodeStudy } from "./CodeStudy";

describe("code study card: repository text (task 35)", () => {
  it("shows a path that looks like markup as plain text, not as an element", async () => {
    const { report } = studyFixture();
    const entry = report.entryPoints[0];
    if (entry === undefined) throw new Error("the fixture has an entry point");
    const hostile = { ...report, entryPoints: [{ ...entry, path: "<img src=x onerror=alert(1)>" }] };
    const { container } = render(<CodeStudy load={vi.fn(async () => ok(hostile))} />);
    const list = await screen.findByTestId("code-study-entries");
    expect(list.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.querySelector("img")).toBeNull();
  });
});