import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { openCard } from "../../test/dom";
import { deadVitalsFixture, reportFixture } from "../../test/fixtures";
import { DeathCertificate } from "./DeathCertificate";
import { reportPartsFor } from "./reportParts";

// .kiro/specs/timeline-history and simulator-scenarios: the certificate hands loaded parts to the timeline and the
// simulator, and each part is requested once even though several cards read it.
const URL_IN = "https://github.com/acme/widget";
const NOW_ISO = "2026-06-15T12:00:00.000Z";

function fakeFetch() {
  return vi.fn(async (url: string, _init: RequestInit) => {
    if (url.endsWith("/ecosystem")) {
      return Response.json({
        owner: "acme",
        repo: "widget",
        checkedAt: NOW_ISO,
        complete: true,
        sources: { scorecard: "not-found", packages: "not-found" },
        scorecard: null,
        scorecardSignals: [],
        packagesMapped: 0,
        packages: [],
      });
    }
    if (url.endsWith("/timeline")) {
      return Response.json({
        owner: "acme",
        repo: "widget",
        checkedAt: NOW_ISO,
        available: true,
        capped: false,
        undated: 0,
        releases: [{ tag: "v1.0.0", name: null, publishedAt: "2020-01-01T00:00:00.000Z", prerelease: false, url: "https://github.com/acme/widget/releases/tag/v1.0.0" }],
      });
    }
    return Response.json({ error: { code: "UPSTREAM_ERROR", message: "x" } }, { status: 502 });
  });
}

describe("DeathCertificate with loaded parts", () => {
  it("asks for each part once, and gives the simulator 'unavailable' for a part that failed", async () => {
    const fetch = fakeFetch();
    render(<DeathCertificate report={reportFixture(deadVitalsFixture())} parts={reportPartsFor(URL_IN, { fetch })} />);
    // The ecosystem answered with no packages: the dependency scenarios are listed, as unavailable with "none found".
    const fixes = await screen.findByTestId("simulator-risk-fixes");
    expect(within(fixes).getByTestId("note-update-dependencies").textContent).toContain("none found");
    // The community part failed: the fork scenario is unavailable, never assumed.
    openCard(screen.getByTestId("simulator"));
    await waitFor(() => expect((screen.getByRole("checkbox", { name: /Adopt a community fork/ }) as HTMLInputElement).disabled).toBe(true));
    expect(screen.getByTestId("note-adopt-fork").textContent).toContain("did not load");
    const asked = (part: string) => fetch.mock.calls.filter((c) => c[0] === `/api/report/${part}`).length;
    expect([asked("ecosystem"), asked("community"), asked("timeline")]).toEqual([1, 1, 1]);
  });
  it("shows the release history in the timeline once the timeline part arrived", async () => {
    render(<DeathCertificate report={reportFixture(deadVitalsFixture())} parts={reportPartsFor(URL_IN, { fetch: fakeFetch() })} />);
    openCard(screen.getByTestId("death-timeline"));
    const last = await screen.findByTestId("history-last-release");
    expect(last.textContent).toBe("Last release: January 1, 2020.");
  });
  it("leaves the old timeline and simulator as they were when no parts are given", () => {
    render(<DeathCertificate report={reportFixture(deadVitalsFixture())} />);
    expect(screen.getByTestId("death-timeline")).toBeTruthy();
    expect(screen.queryByTestId("simulator-risk-fixes")).toBeNull();
  });
});
