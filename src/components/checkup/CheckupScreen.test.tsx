import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "../../../test/dom";
import { doneEvent, ndjsonResponse, row, startEvent } from "../../../test/checkupFixtures";
import { CHECKUP_ERRORS, INTERRUPTED, SEND_NOTICE } from "@/lib/checkupCopy";
import { MAX_MANIFEST_BYTES } from "@/lib/manifest/types";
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

/** A File with the text() method that browsers have and jsdom lacks. */
function withText(text: string, name: string, type: string): File {
  const file = new File([text], name, { type });
  Object.defineProperty(file, "text", { value: async () => text });
  return file;
}

describe("CheckupScreen: the rest of the page", () => {
  const scanned = async (user: ReturnType<typeof userEvent.setup>) => {
    stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
  };

  it("filters the table by class, says when a class is empty, and shows all again", async () => {
    const user = userEvent.setup();
    await scanned(user);
    const group = screen.getByRole("group", { name: "Filter by class" });
    await user.click(within(group).getByRole("button", { name: /^Unknown \(1\)/ }));
    const rows = screen.getAllByTestId("checkup-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.getAttribute("data-class")).toBe("Unknown");
    await user.click(within(group).getByRole("button", { name: /^Critical \(0\)/ }));
    expect(screen.queryAllByTestId("checkup-row")).toHaveLength(0);
    expect(screen.getByText(/No packages are classed Critical/)).toBeTruthy();
    await user.click(within(group).getByRole("button", { name: /^All \(2\)/ }));
    expect(screen.getAllByTestId("checkup-row")).toHaveLength(2);
  });

  it("opens the detail of one package, with its evidence, and closes it again", async () => {
    const user = userEvent.setup();
    await scanned(user);
    const button = screen.getAllByRole("button", { name: /^Details/ })[0]!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await user.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByTestId("checkup-detail")).toBeTruthy();
    await user.click(button);
    expect(screen.queryByTestId("checkup-detail")).toBeNull();
  });

  it("sends includeDev when the dev-dependency box is ticked", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ndjsonResponse([startEvent(1), { type: "package", row: GOOD[0]! }, doneEvent([GOOD[0]!])]));
    render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByLabelText("Also check dev dependencies"));
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({ includeDev: true });
  });

  it("refuses a file over 200 KB in the browser, with what to do next, and sends nothing", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    render(<CheckupScreen />);
    await user.click(screen.getByLabelText("Choose a file"));
    const big = new File(["x".repeat(MAX_MANIFEST_BYTES + 1)], "package.json", { type: "application/json" });
    await user.upload(screen.getByLabelText("Manifest file"), big);
    expect((await screen.findByRole("alert")).textContent).toContain(CHECKUP_ERRORS.FILE_TOO_BIG);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a file type it cannot read, with what to do next", async () => {
    const user = userEvent.setup();
    render(<CheckupScreen />);
    await user.click(screen.getByLabelText("Choose a file"));
    fireEvent.change(screen.getByLabelText("Manifest file"), { target: { files: [withText("hello", "notes.pdf", "application/pdf")] } });
    expect((await screen.findByRole("alert")).textContent).toContain(CHECKUP_ERRORS.FILE_TYPE);
  });

  it("reads a small file in the browser and sends its text with the file name", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ndjsonResponse([startEvent(1), { type: "package", row: GOOD[0]! }, doneEvent([GOOD[0]!])]));
    render(<CheckupScreen />);
    await user.click(screen.getByLabelText("Choose a file"));
    fireEvent.change(screen.getByLabelText("Manifest file"), { target: { files: [withText(MANIFEST, "package.json", "application/json")] } });
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({ manifest: MANIFEST, filename: "package.json" });
  });

  it("refuses a GitHub address that is not a repository, before any request", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    render(<CheckupScreen />);
    await user.click(screen.getByLabelText("GitHub repository"));
    await user.type(screen.getByLabelText("GitHub repository URL"), "https://example.com/x/y");
    await user.click(screen.getByRole("button", { name: "Scan" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/GitHub|github/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a valid GitHub address as githubUrl", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(ndjsonResponse([startEvent(1), { type: "package", row: GOOD[0]! }, doneEvent([GOOD[0]!])]));
    render(<CheckupScreen />);
    await user.click(screen.getByLabelText("GitHub repository"));
    await user.type(screen.getByLabelText("GitHub repository URL"), "https://github.com/acme/app");
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({ githubUrl: "https://github.com/acme/app" });
  });
});

describe("CheckupScreen: small screens", () => {
  it("puts the wide table in its own labelled scroll region that holds its hidden text, with a hint for phones", async () => {
    const user = userEvent.setup();
    stubFetch(ndjsonResponse([startEvent(2), ...GOOD.map((r) => ({ type: "package" as const, row: r })), doneEvent(GOOD)]));
    const { container } = render(<CheckupScreen />);
    await paste(user);
    await user.click(screen.getByRole("button", { name: "Scan" }));
    await screen.findAllByTestId("checkup-row");
    const box = screen.getByTestId("checkup-table-scroll");
    // "relative" keeps the screen-reader-only text inside the box. Without it that text stretched a 375px page to 579px.
    expect(box.className).toContain("relative");
    expect(box.className).toContain("overflow-x-auto");
    expect(box.getAttribute("role")).toBe("region");
    expect(box.getAttribute("aria-label")).toMatch(/scroll sideways/i);
    expect(box.getAttribute("tabindex")).toBe("0");
    expect(screen.getByTestId("checkup-scroll-hint").className).toContain("sm:hidden");
    await expectNoA11yViolations(container);
  });
});