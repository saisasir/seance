import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../../test/dom";
import { doneEvent, ndjsonResponse, row, startEvent } from "../../../test/checkupFixtures";
import { CHECKUP_ERRORS, INTERRUPTED, SEND_NOTICE } from "@/lib/checkupCopy";
import { downloadTextFile } from "../downloadFile";
import { CheckupScreen } from "./CheckupScreen";

vi.mock("../downloadFile", () => ({ downloadTextFile: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const MANIFEST = '{ "dependencies": { "left-pad": "^1.3.0", "old-lib": "1.0.0" } }';

const GOOD = [row({ name: "left-pad" }), row({ name: "old-lib", class: "Unknown", recommendation: null, reasons: ["deps.dev does not know this package."], evidence: [], deepLabel: "not looked up", latestVersion: null, weeklyDownloads: null, sourceRepo: null })];

function stubFetch(...responses: Response[]) {
  const mock = vi.fn(async (_input: string, _init?: RequestInit) => responses.shift() ?? new Response("no", { status: 500 }));
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function paste(user: ReturnType<typeof userEvent.setup>, text = MANIFEST) {
  await user.click(screen.getByLabelText("Manifest text"));
  await user.paste(text);
}

beforeEach(() => {
  window.location.hash = "";
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("CheckupScreen", () => {
  it("states plainly what is sent before any scan", () => {
    render(<CheckupScreen />);
    expect(screen.getByText(SEND_NOTICE)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Dependency check-up");
    expect(screen.getByRole("link", { name: /back to the front door/i }).getAttribute("href")).toBe("/");
  });

  it("scans a pasted manifest, streams rows in, and never shows Unknown as healthy", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    const rows = await screen.findAllByTestId("checkup-row");
    expect(rows).toHaveLength(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/checkup");
    expect(JSON.parse(String(init?.body))).toMatchObject({ manifest: MANIFEST, includeDev: false });
    const unknown = rows.find((r) => r.textContent?.includes("old-lib"))!;
    expect(unknown.getAttribute("data-class")).toBe("Unknown");
    expect(within(unknown).queryByText("Healthy")).toBeNull();
  });

  it("says what to do when there is nothing to scan", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    render(<CheckupScreen />);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    expect((await screen.findByRole("alert")).textContent).toContain(CHECKUP_ERRORS.EMPTY);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the rate-limit message with what to do next, and keeps the form", async () => {
    const user = userEvent.setup();
    stubFetch(Response.json({ error: { code: "RATE_LIMITED" } }, { status: 429 }));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    expect((await screen.findByTestId("checkup-error")).textContent).toBe(CHECKUP_ERRORS.RATE_LIMITED);
    expect(screen.getByLabelText("Manifest text")).toBeTruthy();
  });

  it("says the scan was interrupted when the stream stops early, and keeps the rows it has", async () => {
    const user = userEvent.setup();
    stubFetch(ndjsonResponse([startEvent(2), { type: "package", row: GOOD[0]! }]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    expect((await screen.findByTestId("checkup-interrupted")).textContent).toBe(INTERRUPTED);
    expect(screen.getAllByTestId("checkup-row")).toHaveLength(1);
  });

  it("downloads TRIAGE.md from the rows on the page", async () => {
    const user = userEvent.setup();
    stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await user.click(await screen.findByRole("button", { name: "Download TRIAGE.md" }));
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    const [name, text] = vi.mocked(downloadTextFile).mock.calls[0]!;
    expect(name).toBe("TRIAGE.md");
    expect(text).toContain("left-pad");
    expect(text).toContain("old-lib");
  });

  it("copies a share link that holds names and versions only, never the manifest text", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await user.click(await screen.findByRole("button", { name: "Copy share link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const link = String((writeText.mock.calls[0] as unknown[])[0]);
    expect(link).toContain("/checkup#c=");
    expect(link).not.toContain("dependencies");
    expect(await screen.findByText(/Link copied/)).toBeTruthy();
  });

  it("says the share link is damaged when its hash cannot be read", async () => {
    window.location.hash = "#c=%%%not-a-list";
    render(<CheckupScreen />);
    expect((await screen.findByRole("alert")).textContent).toContain(CHECKUP_ERRORS.BAD_LINK);
  });

  it("has no accessibility violations before and after a scan", async () => {
    const user = userEvent.setup();
    stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    const { container } = render(<CheckupScreen />);
    await expectNoA11yViolations(container);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
    await expectNoA11yViolations(container);
  });
});
