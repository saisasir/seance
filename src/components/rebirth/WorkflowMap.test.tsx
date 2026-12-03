import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { advance, expectNoA11yViolations, mockReducedMotion, useFakeTimers } from "../../../test/dom";
import { vitalsFixture } from "../../../test/fixtures";
import { depsFixture, depsState } from "../../../test/ownDepsFixtures";
import { buildRebirthPrompt } from "@/lib/rebirth/prompt";
import { CONDITION_LABELS, REBIRTH_STAGES, REUSE_RECOMMENDATIONS, SCORE_DIMENSIONS, type RebirthStageId } from "@/lib/rebirth/stages";
import { LANES_CUT, MAP_NO_REPO, MAP_NO_RESULT, MAP_PLANNED_LABEL } from "@/lib/rebirthCopy";
import { WorkflowMap } from "./WorkflowMap";

const tabs = () => screen.getAllByRole("tab");
const stageOf = (id: RebirthStageId) => REBIRTH_STAGES.find((s) => s.id === id)!;
const tab = (id: RebirthStageId) => screen.getByRole("tab", { name: new RegExp(`^${stageOf(id).short}\\b`) });
const panel = () => screen.getByRole("tabpanel");
const bubble = () => document.querySelector(".rb-bubble")?.textContent;

afterEach(() => vi.useRealTimers());

describe("WorkflowMap: the eight stages", () => {
  it("lists the eight stages in order, with the titles the prompt uses", () => {
    render(<WorkflowMap />);
    expect(tabs()).toHaveLength(8);
    const md = buildRebirthPrompt(vitalsFixture()).markdown;
    REBIRTH_STAGES.forEach((stage, i) => {
      expect(tabs()[i]!.textContent, stage.title).toContain(stage.short);
      expect(tabs()[i]!.textContent, stage.title).toContain(stage.title);
      expect(md, stage.title).toContain(stage.title);
    });
  });

  it("says it is a workflow preview that Séance has not run, with no executed result", () => {
    render(<WorkflowMap />);
    expect(screen.getByRole("heading", { name: "Workflow preview" })).toBeTruthy();
    expect(screen.getByText(/Séance has not run this analysis, and nothing here is a finding/)).toBeTruthy();
    expect(panel().textContent).toContain(MAP_PLANNED_LABEL);
    expect(panel().textContent).toContain(MAP_NO_RESULT);
  });

  it("keeps every stage's summary reachable for a screen reader", () => {
    render(<WorkflowMap />);
    REBIRTH_STAGES.forEach((stage, i) => expect(tabs()[i]!.textContent).toContain(stage.summary));
  });

  it("marks stage 1 as Séance's and every other stage as the external AI's", () => {
    render(<WorkflowMap />);
    expect(REBIRTH_STAGES.map((s) => s.by)).toEqual(["seance", "ai", "ai", "ai", "ai", "ai", "ai", "ai"]);
    expect(tabs()[0]!.className).toContain("rb-seance");
    expect(tabs()[1]!.className).toContain("rb-ai");
    expect(panel().textContent).toContain("Done by: Séance");
  });

  it("has a colour key naming who does what", () => {
    render(<WorkflowMap />);
    const key = screen.getByRole("list", { name: "Colour key" });
    expect(key.textContent).toContain("Séance does it");
    expect(key.textContent).toContain("The external AI agent does it");
    expect(key.textContent).toContain("You, or a warning");
  });
});

describe("WorkflowMap: the ghost guide", () => {
  it("says the selected stage's one line, and follows the selection", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    expect(bubble()).toBe(stageOf("selected").ghost);
    await user.click(tab("archaeology"));
    expect(bubble()).toBe(stageOf("archaeology").ghost);
    expect(bubble()!.split(/\s+/).length).toBeLessThanOrEqual(15);
  });

  it("is decoration: hidden from assistive technology", () => {
    render(<WorkflowMap />);
    expect(document.querySelector(".rb-ghost")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("WorkflowMap: inspecting a stage", () => {
  it("shows the inputs, outputs, rules and reuse choices of a clicked stage", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    expect(tab("selected").getAttribute("aria-selected")).toBe("true");
    await user.click(tab("assets"));
    expect(tab("assets").getAttribute("aria-selected")).toBe("true");
    expect(tab("selected").getAttribute("aria-selected")).toBe("false");
    expect(panel().getAttribute("aria-labelledby")).toBe(tab("assets").id);
    const stage = stageOf("assets");
    for (const line of [...stage.inputs, ...stage.outputs, ...stage.rules]) expect(panel().textContent, line).toContain(line);
    for (const label of REUSE_RECOMMENDATIONS) expect(within(panel()).getByText(label)).toBeTruthy();
    expect(panel().textContent).toContain("Done by: the external AI");
  });

  it("shows the five condition labels on the condition stage", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("condition"));
    for (const label of CONDITION_LABELS) expect(within(panel()).getAllByText(label).length).toBeGreaterThan(0);
  });

  it("lets the reader pick each scoring dimension, and shows weights that add up to 100", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("scoring"));
    for (const d of SCORE_DIMENSIONS) {
      const button = within(panel()).getByRole("button", { name: new RegExp(`^${d.label}, weight ${d.weight} percent`) });
      await user.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
      expect(panel().querySelector(".rb-ask")?.textContent, d.label).toContain(d.asks);
    }
    expect(SCORE_DIMENSIONS.reduce((n, d) => n + d.weight, 0)).toBe(100);
    expect(panel().textContent).toContain("Séance shows no scores");
    expect(panel().textContent).toContain("These are weights, not scores");
    expect(panel().textContent).toContain("Historical popularity");
    expect(within(panel()).queryByRole("button", { name: /popular/i })).toBeNull();
  });

  it("has a picture for every stage that says it is an example", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    for (const stage of REBIRTH_STAGES) {
      await user.click(tab(stage.id));
      if (stage.id === "scoring") {
        expect(within(panel()).getByRole("group", { name: "Score dimension weights" })).toBeTruthy();
      } else {
        expect(within(panel()).getByRole("img").getAttribute("aria-label"), stage.id).toMatch(/^Example: /);
      }
    }
  });

  it("shows the matching picture with a rejected connection, and the assets picture with an unverified kind", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("matching"));
    expect(within(panel()).getByRole("img").textContent).toContain("rejected: no technical link");
    await user.click(tab("assets"));
    expect(within(panel()).getByRole("img").textContent).toContain("Unverified");
    expect(within(panel()).getByRole("img").textContent).toContain("kept out of matching");
  });
});

describe("WorkflowMap: keyboard and buttons", () => {
  it("moves between stages with the arrow keys, Home and End, and wraps around", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    tab("selected").focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(tab("condition"));
    expect(tab("condition").getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(tab("archaeology"));
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(document.activeElement).toBe(tab("selected"));
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(tab("blueprint"));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(tab("selected"));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(tab("blueprint"));
  });

  it("puts only the selected stage in the tab order", () => {
    render(<WorkflowMap />);
    expect(tabs().filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });

  it("has Back and Next buttons that stop at the ends, and a Replay button", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    const back = screen.getByRole("button", { name: /Back/ }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: /Next/ }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    await user.click(next);
    expect(tab("condition").getAttribute("aria-selected")).toBe("true");
    await user.click(back);
    expect(tab("selected").getAttribute("aria-selected")).toBe("true");
    for (let i = 0; i < 7; i++) await user.click(next);
    expect(next.disabled).toBe(true);
    expect(tab("blueprint").getAttribute("aria-selected")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Replay this scene" }));
    expect(tab("blueprint").getAttribute("aria-selected")).toBe("true");
  });

  it("announces the stage in plain words, as planned and not run", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("research"));
    expect(screen.getByRole("status").textContent).toBe("Stage 5 of 8: Modern Problem Research. Planned, not run.");
  });
});

describe("WorkflowMap: the guided tour", () => {
  it("explains one stage every few seconds, can be paused, and runs nothing", () => {
    useFakeTimers();
    render(<WorkflowMap />);
    expect(screen.getByText(/The tour explains each stage. It runs nothing./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Guided tour/ }));
    expect(screen.getByRole("button", { name: /Pause tour/ })).toBeTruthy();
    advance(5200);
    expect(tab("condition").getAttribute("aria-selected")).toBe("true");
    advance(5200);
    expect(tab("archaeology").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Pause tour/ }));
    advance(15000);
    expect(tab("archaeology").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: /Guided tour/ })).toBeTruthy();
  });

  it("stops by itself on the last stage and can start again from the first", () => {
    useFakeTimers();
    render(<WorkflowMap />);
    fireEvent.click(screen.getByRole("button", { name: /Guided tour/ }));
    advance(5200 * 7 + 100);
    expect(tab("blueprint").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: /Guided tour/ })).toBeTruthy();
    advance(20000);
    expect(tab("blueprint").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Guided tour/ }));
    expect(tab("selected").getAttribute("aria-selected")).toBe("true");
  });

  it("is stopped by the reader choosing a stage", () => {
    useFakeTimers();
    render(<WorkflowMap />);
    fireEvent.click(screen.getByRole("button", { name: /Guided tour/ }));
    act(() => void fireEvent.click(tab("scoring")));
    advance(20000);
    expect(tab("scoring").getAttribute("aria-selected")).toBe("true");
  });

  it("never plays by itself, and offers no auto-play, when the reader asks for less motion", () => {
    mockReducedMotion(true);
    useFakeTimers();
    render(<WorkflowMap />);
    expect(screen.queryByRole("button", { name: /Guided tour/ })).toBeNull();
    advance(30000);
    expect(tab("selected").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: /Next/ })).toBeTruthy();
  });
});

describe("WorkflowMap: who does what", () => {
  const openLanes = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Who does what" }));

  it("shows three lanes, where Séance's part ends, and that nothing comes back", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    expect(screen.getByRole("button", { name: "Journey" }).getAttribute("aria-pressed")).toBe("true");
    await openLanes(user);
    expect(screen.getByRole("button", { name: "Who does what" }).getAttribute("aria-pressed")).toBe("true");
    const lanes = screen.getByTestId("rebirth-lanes");
    const rows = Array.from(lanes.querySelectorAll(".rb-lanename")).map((r) => r.textContent);
    expect(rows).toEqual(["You", "Séance", "External AI agent"]);
    expect(lanes.textContent).toContain(LANES_CUT);
    expect(lanes.textContent).toContain("Everything below this line happens outside Séance.");
    expect(document.body.textContent).toContain("Séance receives nothing back");
    expect(document.body.textContent).toContain("Not integrated yet");
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("puts Séance on stage 1 only, and the external AI on stages 2 to 8", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await openLanes(user);
    const chips = within(screen.getByTestId("rebirth-lanes")).getAllByRole("button");
    expect(chips).toHaveLength(8);
    expect(chips[0]!.className).toContain("rb-seance");
    chips.slice(1).forEach((c) => expect(c.className).toContain("rb-ai"));
  });

  it("opens a stage in the journey when its chip is pressed", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await openLanes(user);
    await user.click(within(screen.getByTestId("rebirth-lanes")).getByRole("button", { name: /Stage 3/ }));
    expect(tab("archaeology").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Journey" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("WorkflowMap: the repository on stage 1", () => {
  it("says no repository is chosen when none is loaded, and draws an example repository", () => {
    render(<WorkflowMap />);
    expect(screen.getByText(MAP_NO_REPO)).toBeTruthy();
    expect(within(panel()).getByRole("img").textContent).toContain("Your repository");
  });

  it("shows only the verified facts of the loaded repository, and its name on the slab", () => {
    render(<WorkflowMap vitals={vitalsFixture()} />);
    expect(panel().textContent).toContain("Repository: acme/widget");
    expect(panel().textContent).toContain("Stars (current count): 120");
    expect(panel().textContent).toContain("License: MIT");
    expect(within(panel()).getByRole("img").textContent).toContain("acme/widget");
    expect(screen.queryByText(MAP_NO_REPO)).toBeNull();
  });
});

describe("WorkflowMap: no fake analysis (P7)", () => {
  const FAKE = [/\b(completed|in progress|running)\b/i, /\bdone\b(?! by)/i, /\b\d{1,3}\s*\/\s*100\b/, /score\s*[:=]\s*\d/i];

  it("shows no progress bar, no completed state and no score value on any stage", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap vitals={vitalsFixture()} />);
    for (const stage of REBIRTH_STAGES) {
      await user.click(tab(stage.id));
      expect(screen.queryByRole("progressbar"), stage.id).toBeNull();
      expect(container.querySelector("[role=meter], progress, meter"), stage.id).toBeNull();
      for (const re of FAKE) expect(container.textContent ?? "", `${stage.id} ${re}`).not.toMatch(re);
    }
  });

  it("holds in the who-does-what view too", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap />);
    await user.click(screen.getByRole("button", { name: "Who does what" }));
    for (const re of FAKE) expect(container.textContent ?? "", String(re)).not.toMatch(re);
  });

  it("labels every node in the pictures as an example kind, never as a finding", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("matching"));
    expect(within(panel()).getByRole("img").textContent).toContain("example kind");
    await user.click(tab("assets"));
    expect(within(panel()).getByRole("img").textContent).toContain("Each kind is an example of what to look for, not a finding.");
  });
});

describe("WorkflowMap: motion", () => {
  const motionNodes = (root: HTMLElement) => root.getElementsByTagName("animateMotion").length;

  it("plays the travelling dots and one-time reveals when motion is allowed", () => {
    mockReducedMotion(false);
    const { container } = render(<WorkflowMap />);
    expect(container.querySelector(".rb-calm")).toBeNull();
    expect(motionNodes(container)).toBeGreaterThan(0);
    expect(container.querySelector(".rb-a")).toBeTruthy();
  });

  it("leaves out every moving part when the reader asks for less motion, and still shows every node", async () => {
    mockReducedMotion(true);
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap />);
    expect(container.querySelector(".rb-calm")).toBeTruthy();
    for (const stage of REBIRTH_STAGES) {
      await user.click(tab(stage.id));
      expect(motionNodes(container), stage.id).toBe(0);
      expect(container.querySelector(".rb-beam, .rb-lens, .rb-march, .rb-flick, .rb-shim, .rb-ring"), stage.id).toBeNull();
    }
    await user.click(tab("blueprint"));
    expect(within(panel()).getByRole("img").textContent).toContain("NEW DESIGN");
    expect(tabs()).toHaveLength(8);
  });
});

describe("WorkflowMap: accessibility", () => {
  it("has no violations on the first stage with a repository loaded", async () => {
    const { container } = render(<WorkflowMap vitals={vitalsFixture()} />);
    await expectNoA11yViolations(container);
  });

  it("has no violations on a picture stage and on the scoring stage with a dimension picked", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap />);
    await user.click(tab("archaeology"));
    await expectNoA11yViolations(container);
    await user.click(tab("scoring"));
    await user.click(within(panel()).getByRole("button", { name: /^Technical reusability/ }));
    await expectNoA11yViolations(container);
  });

  it("has no violations in the who-does-what view", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap />);
    await user.click(screen.getByRole("button", { name: "Who does what" }));
    await expectNoA11yViolations(container);
  });
});

describe("WorkflowMap: this repository's real facts", () => {
  const picture = () => within(panel()).getByRole("img");
  const real = (over = {}) => ({ ...vitalsFixture(), ...over });

  it("describes each stage 1 box when nothing is loaded, and shows the real value once a repository is", () => {
    const { unmount } = render(<WorkflowMap />);
    expect(picture().textContent).toContain("current count");
    expect(picture().textContent).not.toContain("120");
    unmount();
    render(<WorkflowMap vitals={real()} />);
    expect(picture().getAttribute("aria-label")).toMatch(/^acme\/widget: six facts Séance verified from GitHub/);
    for (const value of ["acme/widget", "120", "14", "2015-03-01", "MIT", "No"]) expect(picture().textContent, value).toContain(value);
  });

  it("shows stage 2's measured evidence and Séance's own rules, labelled a starting hypothesis", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap vitals={real({ status: "dead", archived: true, percentUnansweredIssues: 67 })} />);
    await user.click(tab("condition"));
    const text = picture().textContent ?? "";
    expect(text).toContain("Archived by the owner");
    expect(text).toContain("67% unanswered");
    expect(text).toContain("Séance's rules:");
    expect(text).toContain("dead");
    expect(text).toContain("a hypothesis");
    expect(picture().getAttribute("aria-label")).toContain("as a starting hypothesis");
    expect(text).toContain("Séance cannot judge this. The AI does.");
    expect(picture().getAttribute("aria-label")).toContain("The AI chooses the label.");
  });

  it("shows only example boxes in stage 2 when nothing is loaded", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap />);
    await user.click(tab("condition"));
    expect(picture().textContent).not.toContain("Séance's rules:");
    expect(picture().textContent).not.toContain("unanswered");
  });

  it("shows in stage 3 what Séance itself read, and that it read no folder tree or source code", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap vitals={real()} dependencies={depsFixture()} />);
    await user.click(tab("archaeology"));
    const text = picture().textContent ?? "";
    expect(text).toContain("read package.json: 2 runtime, 5 dev");
    expect(text).toContain("read 20 characters");
    expect(text.match(/not read by Séance/g)).toHaveLength(2);
    expect(picture().getAttribute("aria-label")).toContain("did not read the folder tree or any source code");
  });

  it("lists the package names Séance read, with a next step for every way the files can fail", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<WorkflowMap vitals={real()} dependencies={depsFixture()} />);
    await user.click(tab("archaeology"));
    const names = within(panel()).getByRole("list", { name: "Declared runtime dependencies" }).textContent ?? "";
    expect(names).toContain("left-pad ^1.3.0");
    expect(names).toContain("lodash 4.17.21");
    expect(panel().textContent).toContain("Séance read no source code.");
    rerender(<WorkflowMap vitals={real()} dependencies={null} />);
    expect(panel().textContent).toContain("Load the repository again to retry.");
    rerender(<WorkflowMap vitals={real()} dependencies={depsState("unavailable")} />);
    expect(panel().textContent).toContain("Load the repository again to retry.");
    rerender(<WorkflowMap vitals={real()} dependencies={depsState("unreadable")} />);
    expect(panel().textContent).toContain("Open it on GitHub to read it yourself.");
    rerender(<WorkflowMap vitals={real()} dependencies={depsState("no-manifest")} />);
    expect(panel().textContent).toContain("found no package.json");
  });

  it("says plainly when a project declares no runtime packages, instead of showing an empty list", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap vitals={real()} dependencies={depsFixture({ runtimeCount: 0, devCount: 4, rows: [] })} />);
    await user.click(tab("archaeology"));
    expect(panel().textContent).toContain("No runtime packages are declared. 4 dev packages are counted, not listed.");
    expect(picture().textContent).toContain("read package.json: 0 runtime, 4 dev");
  });
  it("shows no dependency section when no repository is loaded", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap dependencies={depsFixture()} />);
    await user.click(tab("archaeology"));
    expect(within(panel()).queryByRole("list", { name: "Declared runtime dependencies" })).toBeNull();
    expect(panel().textContent).not.toContain("Dependencies Séance read");
  });

  it("never shows a real value in the stages the external AI does, even with a repository loaded", async () => {
    const user = userEvent.setup();
    render(<WorkflowMap vitals={real()} dependencies={depsFixture()} />);
    for (const id of ["assets", "research", "matching", "scoring", "blueprint"] as const) {
      await user.click(tab(id));
      const text = panel().querySelector("svg, .rb-scene")?.textContent ?? "";
      for (const value of ["acme/widget", "120", "left-pad", "lodash", "2015-03-01"]) expect(text, `${id} ${value}`).not.toContain(value);
    }
  });

  it("holds the honesty rules with real data loaded: no score value, no progress", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap vitals={real()} dependencies={depsFixture()} />);
    for (const stage of REBIRTH_STAGES) {
      await user.click(tab(stage.id));
      const text = container.textContent ?? "";
      expect(text, stage.id).not.toMatch(/\b(completed|in progress|running)\b/i);
      expect(text, stage.id).not.toMatch(/\b\d{1,3}\s*\/\s*100\b/);
      expect(screen.queryByRole("progressbar"), stage.id).toBeNull();
    }
  });

  it("has no accessibility violations on stages 2 and 3 with real data", async () => {
    const user = userEvent.setup();
    const { container } = render(<WorkflowMap vitals={real()} dependencies={depsFixture()} />);
    await user.click(tab("condition"));
    await expectNoA11yViolations(container);
    await user.click(tab("archaeology"));
    await expectNoA11yViolations(container);
  });
});