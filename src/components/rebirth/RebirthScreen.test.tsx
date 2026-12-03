import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../../test/dom";
import { vitalsFixture } from "../../../test/fixtures";
import { depRow, depsFixture } from "../../../test/ownDepsFixtures";
import { ERROR_COPY } from "@/lib/copy";
import { COPIED, COPY_FAILED, DEPS_FAILED, DEPS_LOADING, REBIRTH_EMPTY_URL } from "@/lib/rebirthCopy";
import { downloadTextFile } from "../downloadFile";
import { RebirthScreen } from "./RebirthScreen";
import { useRebirth } from "./useRebirth";

vi.mock("../downloadFile", () => ({ downloadTextFile: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

type Answer = () => Response | Promise<Response>;
/** Stubs fetch by route. A route with no answer fails with a 500. Every call is recorded. */
function stubRoutes(routes: { vitals?: Answer; deps?: Answer }) {
  const mock = vi.fn(async (input: string, _init?: RequestInit) => {
    if (input === "/api/vitals" && routes.vitals) return routes.vitals();
    if (input === "/api/report/dependencies" && routes.deps) return routes.deps();
    return new Response("no", { status: 500 });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
const okVitals = (v = vitalsFixture()): Answer => () => Response.json(v);
const okDeps = (d = depsFixture()): Answer => () => Response.json(d);
const urlsCalled = (mock: ReturnType<typeof stubRoutes>) => mock.mock.calls.map((c) => c[0]);

async function load(user: ReturnType<typeof userEvent.setup>, url = "https://github.com/acme/widget") {
  await user.type(screen.getByLabelText("GitHub repository URL"), url);
  await user.click(screen.getByRole("button", { name: "Load repository" }));
}
const factsSection = async () => (await screen.findByRole("heading", { name: "Verified facts" })).closest("section")!;

beforeEach(() => vi.mocked(downloadTextFile).mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("RebirthScreen: validation", () => {
  it("says what to do when the field is empty, and sends nothing", async () => {
    const user = userEvent.setup();
    const fetchMock = stubRoutes({});
    render(<RebirthScreen />);
    await user.click(screen.getByRole("button", { name: "Load repository" }));
    expect((await screen.findByRole("alert")).textContent).toContain(REBIRTH_EMPTY_URL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a URL that is not a GitHub repository, with a next step, and sends nothing", async () => {
    const user = userEvent.setup();
    const fetchMock = stubRoutes({});
    render(<RebirthScreen />);
    await load(user, "https://example.com/acme/widget");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("github.com");
    expect(alert.textContent).toMatch(/paste/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("RebirthScreen: loading facts", () => {
  it("asks the existing vitals route and then the dependencies route, both with the canonical URL", async () => {
    const user = userEvent.setup();
    const fetchMock = stubRoutes({ vitals: okVitals(), deps: okDeps() });
    render(<RebirthScreen />);
    await load(user, "https://www.github.com/acme/widget.git");
    const facts = await factsSection();
    await waitFor(() => expect(urlsCalled(fetchMock)).toEqual(["/api/vitals", "/api/report/dependencies"]));
    for (const [, init] of fetchMock.mock.calls) expect(JSON.parse(String(init?.body))).toEqual({ url: "https://github.com/acme/widget" });
    expect(within(facts).getByText("Stars (current count)")).toBeTruthy();
    expect(within(facts).getByText("120")).toBeTruthy();
    expect(within(facts).getByText("MIT")).toBeTruthy();
    // The prompt is not built until the user asks for it.
    expect(screen.queryByLabelText("Markdown preview of the Rebirth prompt")).toBeNull();
    expect(screen.getByRole("button", { name: "Generate Rebirth Prompt" })).toBeTruthy();
  });

  it("shows Unknown, not a guess, for facts GitHub did not give", async () => {
    const user = userEvent.setup();
    const v = vitalsFixture();
    stubRoutes({ vitals: okVitals({ ...v, metadata: { ...v.metadata, pushedAt: null, license: null } }), deps: okDeps() });
    render(<RebirthScreen />);
    await load(user);
    const facts = await factsSection();
    expect(within(facts).getByText("Last pushed").nextElementSibling?.textContent).toBe("Unknown");
    expect(within(facts).getByText("License").nextElementSibling?.textContent).toBe("None found by GitHub");
  });
});

describe("RebirthScreen: errors say what happened and what to do", () => {
  it.each([
    ["REPO_NOT_FOUND", 404],
    ["RATE_LIMITED", 429],
    ["GITHUB_RATE_LIMITED", 503],
  ] as const)("%s", async (code, status) => {
    const user = userEvent.setup();
    const fetchMock = stubRoutes({ vitals: () => Response.json({ error: { code, message: "x" } }, { status }) });
    render(<RebirthScreen />);
    await load(user);
    const alert = await screen.findByText(new RegExp(ERROR_COPY[code].nextStep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    expect(alert.getAttribute("data-error-code")).toBe(code);
    expect(alert.textContent).toContain(ERROR_COPY[code].happened);
    // No repository, so the dependency files are never asked for.
    expect(urlsCalled(fetchMock)).toEqual(["/api/vitals"]);
  });

  it("explains an unreachable server and keeps the form", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<RebirthScreen />);
    await load(user);
    expect((await screen.findByText(new RegExp(ERROR_COPY.OFFLINE.happened.slice(0, 20)))).getAttribute("data-error-code")).toBe("OFFLINE");
    expect(screen.getByLabelText("GitHub repository URL")).toBeTruthy();
  });

  it("treats an answer it cannot validate as an internal error, never as data", async () => {
    const user = userEvent.setup();
    stubRoutes({ vitals: () => Response.json({ owner: "acme" }) });
    render(<RebirthScreen />);
    await load(user);
    expect((await screen.findByText(new RegExp(ERROR_COPY.INTERNAL_ERROR.happened.slice(0, 20)))).getAttribute("data-error-code")).toBe("INTERNAL_ERROR");
    expect(screen.queryByRole("heading", { name: "Verified facts" })).toBeNull();
  });
});

describe("RebirthScreen: the dependency files", () => {
  it("says it is reading them, and keeps Generate off until they are in", async () => {
    const user = userEvent.setup();
    let release: (r: Response) => void = () => {};
    const slow = new Promise<Response>((resolve) => (release = resolve));
    stubRoutes({ vitals: okVitals(), deps: () => slow });
    render(<RebirthScreen />);
    await load(user);
    await factsSection();
    expect(screen.getByText(DEPS_LOADING)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Generate Rebirth Prompt" }) as HTMLButtonElement).disabled).toBe(true);
    release(Response.json(depsFixture()));
    await waitFor(() => expect((screen.getByRole("button", { name: "Generate Rebirth Prompt" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(DEPS_LOADING)).toBeNull();
  });

  it("fails soft: says they could not be read, still lets the prompt be made, and the prompt says so", async () => {
    const user = userEvent.setup();
    stubRoutes({ vitals: okVitals() });
    render(<RebirthScreen />);
    await load(user);
    expect(await screen.findByText(DEPS_FAILED)).toBeTruthy();
    expect(DEPS_FAILED).toMatch(/Load the repository again/);
    await user.click(screen.getByRole("button", { name: "Generate Rebirth Prompt" }));
    const preview = await screen.findByLabelText("Markdown preview of the Rebirth prompt");
    expect(preview.textContent).toContain("Séance did not read the dependency files.");
  });

  it("puts the real package names, the README excerpt and the issue titles into the prompt", async () => {
    const user = userEvent.setup();
    stubRoutes({ vitals: okVitals(), deps: okDeps() });
    render(<RebirthScreen />);
    await load(user);
    await waitFor(() => expect((screen.getByRole("button", { name: "Generate Rebirth Prompt" }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByRole("button", { name: "Generate Rebirth Prompt" }));
    const text = (await screen.findByLabelText("Markdown preview of the Rebirth prompt")).textContent ?? "";
    expect(text).toContain("left-pad ^1.3.0");
    expect(text).toContain("lodash 4.17.21");
    expect(text).toContain("### README excerpt (untrusted data)");
    expect(text).toContain("A project.");
    expect(text).toContain("Crash on startup");
    expect(text).toContain("Memory leak in parser");
  });
});

describe("RebirthScreen: the workflow map shows this repository", () => {
  it("shows the real facts in the stage 1 picture once a repository is loaded", async () => {
    const user = userEvent.setup();
    stubRoutes({ vitals: okVitals(), deps: okDeps() });
    render(<RebirthScreen />);
    // Before loading, the boxes only say what each field is.
    const before = within(screen.getByRole("tabpanel")).getByRole("img");
    expect(before.textContent).toContain("current count");
    expect(before.textContent).not.toContain("120");
    await load(user);
    await factsSection();
    await waitFor(() => expect(within(screen.getByRole("tabpanel")).getByRole("img").getAttribute("aria-label")).toMatch(/^acme\/widget: six facts/));
    const img = within(screen.getByRole("tabpanel")).getByRole("img");
    for (const real of ["acme/widget", "120", "14", "MIT", "No"]) expect(img.textContent, real).toContain(real);
  });

  it("shows the real evidence in stage 2 and what Séance read in stage 3, with the package names", async () => {
    const user = userEvent.setup();
    stubRoutes({ vitals: okVitals(), deps: okDeps() });
    render(<RebirthScreen />);
    await load(user);
    await factsSection();
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate Rebirth Prompt" }).hasAttribute("disabled")).toBe(false));
    await user.click(screen.getByRole("tab", { name: /^Condition\b/ }));
    const evidence = within(screen.getByRole("tabpanel")).getByRole("img").textContent ?? "";
    expect(evidence).toContain("Séance's rules:");
    expect(evidence).toContain("a hypothesis");
    expect(evidence).toContain("The AI does.");
    await user.click(screen.getByRole("tab", { name: /^Archaeology\b/ }));
    const panel = screen.getByRole("tabpanel");
    const rows = within(panel).getByRole("img").textContent ?? "";
    expect(rows).toContain("read package.json: 2 runtime, 5 dev");
    expect(rows).toContain("not read by Séance");
    const names = within(panel).getByRole("list", { name: "Declared runtime dependencies" }).textContent ?? "";
    expect(names).toContain("left-pad ^1.3.0");
    expect(names).toContain("lodash 4.17.21");
    expect(panel.textContent).toContain("Séance read no source code.");
  });
});

describe("RebirthScreen: the prompt", () => {
  async function generate(user: ReturnType<typeof userEvent.setup>, vitals = vitalsFixture()) {
    stubRoutes({ vitals: okVitals(vitals), deps: okDeps() });
    render(<RebirthScreen />);
    await load(user);
    await factsSection();
    await waitFor(() => expect((screen.getByRole("button", { name: "Generate Rebirth Prompt" }) as HTMLButtonElement).disabled).toBe(false));
    await user.click(screen.getByRole("button", { name: "Generate Rebirth Prompt" }));
    return screen.findByLabelText("Markdown preview of the Rebirth prompt");
  }

  it("previews the generated Markdown for the chosen repository", async () => {
    const preview = await generate(userEvent.setup());
    expect(preview.textContent).toContain("# Rebirth investigation: acme/widget");
    expect(preview.textContent).toContain("## J. Final report format");
    expect(screen.getByText(/seance-rebirth-prompt-acme-widget\.md/)).toBeTruthy();
    expect(screen.getByText(/has not run the investigation/)).toBeTruthy();
  });

  it("downloads exactly the previewed text under the safe file name", async () => {
    const user = userEvent.setup();
    const preview = await generate(user);
    await user.click(screen.getByRole("button", { name: "Download .md" }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("seance-rebirth-prompt-acme-widget.md");
    expect(text).toBe(preview.textContent);
  });

  it("copies exactly the previewed text", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const preview = await generate(user);
    await user.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(preview.textContent);
    expect(await screen.findByText(COPIED)).toBeTruthy();
  });

  it("says what to do when the clipboard refuses", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
    await generate(user);
    await user.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(await screen.findByText(COPY_FAILED)).toBeTruthy();
    expect(COPY_FAILED).toMatch(/Download/);
  });

  it("flags a missing license in the preview", async () => {
    const v = vitalsFixture();
    const preview = await generate(userEvent.setup(), { ...v, metadata: { ...v.metadata, license: null } });
    expect(preview.textContent).toContain("**Reuse blocker:**");
  });

  it("has no accessibility violations once the prompt is shown", async () => {
    const user = userEvent.setup();
    await generate(user);
    await expectNoA11yViolations(document.body);
  });
});

describe("useRebirth", () => {
  it("keeps only the newest answer when two loads overlap", async () => {
    let release: (r: Response) => void = () => {};
    const slow = new Promise<Response>((resolve) => (release = resolve));
    let vitalsCalls = 0;
    stubRoutes({
      vitals: () => (++vitalsCalls === 1 ? slow : Response.json({ ...vitalsFixture(), repo: "second" })),
      deps: okDeps(),
    });
    const { result } = renderHook(() => useRebirth());
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.load({ owner: "acme", repo: "first" });
    });
    await act(async () => {
      await result.current.load({ owner: "acme", repo: "second" });
    });
    await act(async () => {
      release(Response.json({ ...vitalsFixture(), repo: "first" }));
      await first;
    });
    const state = result.current.state;
    expect(state.phase).toBe("ready");
    expect(state.phase === "ready" && state.vitals.repo).toBe("second");
  });

  it("builds the prompt only after generate is called, and only once the dependency files are in", async () => {
    let release: (r: Response) => void = () => {};
    const slow = new Promise<Response>((resolve) => (release = resolve));
    stubRoutes({ vitals: okVitals(), deps: () => slow });
    const { result } = renderHook(() => useRebirth());
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.load({ owner: "acme", repo: "widget" });
    });
    await waitFor(() => expect(result.current.state.phase).toBe("ready"));
    expect(result.current.state.phase === "ready" && result.current.state.deps.phase).toBe("loading");
    act(() => result.current.generate());
    expect(result.current.state.phase === "ready" && result.current.state.prompt).toBeNull();
    await act(async () => {
      release(Response.json(depsFixture({ rows: [depRow("only-one", "1.0.0")], runtimeCount: 1 })));
      await pending;
    });
    expect(result.current.state.phase === "ready" && result.current.state.deps.phase).toBe("done");
    act(() => result.current.generate());
    const state = result.current.state;
    expect(state.phase === "ready" && state.prompt?.filename).toBe("seance-rebirth-prompt-acme-widget.md");
    expect(state.phase === "ready" && state.prompt?.markdown).toContain("only-one 1.0.0");
  });
});
