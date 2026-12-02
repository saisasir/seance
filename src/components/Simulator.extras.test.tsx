import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { expectNoA11yViolations, openCard } from "../../test/dom";
import { daysAgo, vitalsFixture } from "../../test/fixtures";
import { SIMULATOR_COPY } from "@/lib/copy";
import { revivalScore } from "@/lib/score";
import type { VitalSigns } from "@/lib/schemas";
import { scoreInputsFrom } from "@/lib/simulator";
import type { CommunityInput, EcosystemInput } from "@/lib/simulatorExtras";
import { Simulator } from "./Simulator";

// .kiro/specs/simulator-scenarios, Requirements 1, 2-6, 7 and 9.
function dead(overrides: Partial<VitalSigns> = {}): VitalSigns {
  const base = vitalsFixture();
  const v: VitalSigns = {
    ...base,
    status: "dead",
    daysSinceLastActivity: 2000,
    activitySource: "commit",
    percentUnansweredIssues: 80,
    issueCloseRate: 20,
    hasLicense: false,
    archived: true,
    backlog: { ...base.backlog, openIssues: 12, openPullRequests: 3 },
    ciStatus: "failing",
    ...overrides,
  };
  return { ...v, revival: revivalScore(scoreInputsFrom(v), "dead") };
}
const community: CommunityInput = { complete: true, findings: [{ kind: "fork", dateKind: "last-commit", date: daysAgo(20), repoFullName: "dave/widget" }] };
const ecosystem: EcosystemInput = { packages: [{ system: "NPM", name: "widget", advisoryCount: 2, deprecated: true }] };
const risks = () => within(screen.getByTestId("simulator-risk-list"));
const riskIds = () => risks().getAllByRole("listitem").map((li) => li.getAttribute("data-risk"));

describe("Simulator with the extra data", () => {
  it("without the extra data it shows the old seven scenarios, and a risk list that says registry data is unknown", () => {
    render(<Simulator vitals={dead()} />);
    openCard(document.body);
    expect(screen.getAllByRole("checkbox")).toHaveLength(7);
    expect(screen.queryByTestId("simulator-risk-fixes")).toBeNull();
    expect(risks().getByText(/Security advisories and deprecation: unknown/).closest("li")?.getAttribute("data-kind")).toBe("unknown");
    expect(screen.getByTestId("simulator-risks-hypothetical").textContent).toMatch(/^Hypothetical/);
  });
  it("lists the fork scenario as hypothetical, and the real score does not move when it is ticked", async () => {
    const user = userEvent.setup();
    const v = dead();
    render(<Simulator vitals={v} community={community} />);
    openCard(document.body);
    expect(screen.getAllByRole("checkbox")).toHaveLength(8);
    const row = screen.getByRole("checkbox", { name: /Adopt a community fork/ }).closest("li")!;
    expect(row.textContent).toContain("Hypothetical");
    expect(row.textContent).toContain("does not say the fork is good or maintained");
    await user.click(screen.getByRole("checkbox", { name: /Adopt a community fork/ }));
    const result = screen.getByTestId("simulator-result");
    expect(result.textContent).toContain(`${SIMULATOR_COPY.real}: ${v.revival.score}.`);
    expect(result.textContent).not.toContain(`${SIMULATOR_COPY.simulated}: ${v.revival.score} `);
    expect(v.revival.score).toBe(revivalScore(scoreInputsFrom(v), "dead").score);
  });
  it("shows the fork scenario as unavailable, not assumed, when the community part failed to load", () => {
    render(<Simulator vitals={dead()} community="unavailable" />);
    openCard(document.body);
    const box = screen.getByRole("checkbox", { name: /Adopt a community fork/ }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByTestId("note-adopt-fork").textContent).toContain("did not load");
  });
  it("puts the dependency scenarios in the risks panel only, says they do not change the score, and clears the lines when ticked", async () => {
    const user = userEvent.setup();
    const v = dead();
    render(<Simulator vitals={v} ecosystem={ecosystem} />);
    openCard(document.body);
    // Seven score fixes in the list. The two dependency fixes are inside the panel.
    const panel = screen.getByTestId("simulator-risks");
    expect(within(panel).getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.getAllByRole("checkbox")).toHaveLength(9);
    expect(within(screen.getByTestId("simulator-risk-fixes")).getAllByText(/This does not change the score\. It removes these risks\./)).toHaveLength(2);
    expect(riskIds()).toEqual(expect.arrayContaining(["advisories", "deprecated"]));
    const before = screen.getByTestId("simulator-result").textContent;
    await user.click(screen.getByRole("checkbox", { name: /Update the dependencies/ }));
    expect(riskIds()).not.toContain("advisories");
    expect(riskIds()).toContain("deprecated");
    expect(screen.getByTestId("simulator-risks-cleared").textContent).toContain("Hypothetically cleared: Known security advisories");
    expect(screen.getByTestId("simulator-result").textContent).toBe(before);
    expect(screen.queryByTestId("simulator-parts")).toBeNull();
  });
  it("shows the dependency scenarios as unavailable when the ecosystem record failed to load", () => {
    render(<Simulator vitals={dead()} ecosystem="unavailable" />);
    openCard(document.body);
    for (const name of [/Update the dependencies/, /Replace deprecated libraries/]) {
      expect((screen.getByRole("checkbox", { name }) as HTMLInputElement).disabled).toBe(true);
    }
    expect(screen.getByTestId("note-update-dependencies").textContent).toContain("did not load");
    expect(risks().getByText(/did not load/)).toBeTruthy();
    expect(riskIds()).not.toContain("advisories");
  });
  it("removes a risk line after the matching score scenario is ticked, and keeps test coverage as not measured", async () => {
    const user = userEvent.setup();
    render(<Simulator vitals={dead()} />);
    openCard(document.body);
    expect(riskIds()).toEqual(expect.arrayContaining(["archived", "license", "ci"]));
    await user.click(screen.getByRole("checkbox", { name: /Unarchive/ }));
    await user.click(screen.getByRole("checkbox", { name: /Add a license/ }));
    expect(riskIds()).not.toContain("archived");
    expect(riskIds()).not.toContain("license");
    expect(risks().getByText(/Test coverage: not measured/)).toBeTruthy();
  });
  it("has no accessibility violations with every part loaded", async () => {
    const { container } = render(<Simulator vitals={dead()} ecosystem={ecosystem} community={community} />);
    openCard(document.body);
    await expectNoA11yViolations(container);
  });
});
