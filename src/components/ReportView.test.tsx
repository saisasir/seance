import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockReducedMotion } from "../../test/dom";
import { reportFixture } from "../../test/fixtures";
import { ERROR_COPY } from "@/lib/copy";
import { ReportView } from "./ReportView";

const jsonResponse = (body: unknown, status = 200) => Response.json(body, { status });
const apiError = (code: string, status: number) => jsonResponse({ error: { code, message: "ignored" } }, status);

function stubFetch(...replies: (Response | Error | (() => Promise<Response>))[]) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected extra fetch");
    if (reply instanceof Error) throw reply;
    return typeof reply === "function" ? reply() : reply;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function setup(owner = "acme", repo = "widget") {
  const onHome = vi.fn();
  const view = render(<ReportView owner={owner} repo={repo} onHome={onHome} />);
  return { onHome, ...view };
}

const headline = () => screen.findByRole("heading", { level: 1 });

/** community-fixes: the certificate also asks /api/report/community, so count the autopsy calls on their own. */
const autopsyCalls = (fetchMock: ReturnType<typeof stubFetch>) => fetchMock.mock.calls.filter(([url]) => url === "/api/autopsy");

describe("ReportView", () => {
  beforeEach(() => mockReducedMotion(true));

  it("shows the loading screen, then the certificate", async () => {
    const fetchMock = stubFetch(jsonResponse(reportFixture()));
    setup();

    expect(screen.getByTestId("loading-message").textContent).toBe("Summoning the spirit...");
    expect((await headline()).textContent).toBe("Proof of Lifeacme/widget");
    expect(screen.queryByTestId("loading-message")).toBeNull();

    expect(autopsyCalls(fetchMock)).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/autopsy");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ url: "https://github.com/acme/widget" });
  });

  it.each([
    ["REPO_NOT_FOUND", 404],
    ["GITHUB_RATE_LIMITED", 503],
    ["RATE_LIMITED", 429],
    ["AI_FAILED", 502],
    ["NETWORK_ERROR", 502],
    ["UPSTREAM_ERROR", 502],
    ["INTERNAL_ERROR", 500],
  ] as const)("shows the %s screen", async (code, status) => {
    stubFetch(apiError(code, status));
    setup();
    expect((await headline()).textContent).toBe(ERROR_COPY[code].headline);
    expect(document.querySelector(`[data-error-code="${code}"]`)).toBeTruthy();
  });

  it("shows the OFFLINE screen when the browser cannot reach the server", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    setup();
    expect((await headline()).textContent).toBe(ERROR_COPY.OFFLINE.headline);
  });

  it("shows INTERNAL_ERROR when the answer is not a valid report", async () => {
    stubFetch(jsonResponse({ vitals: {}, autopsy: {} }));
    setup();
    expect((await headline()).textContent).toBe(ERROR_COPY.INTERNAL_ERROR.headline);
  });

  it("retries after an error and then shows the report", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(apiError("AI_FAILED", 502), jsonResponse(reportFixture()));
    setup();

    expect((await headline()).textContent).toBe(ERROR_COPY.AI_FAILED.headline);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect((await headline()).textContent).toBe("Proof of Lifeacme/widget");
    expect(autopsyCalls(fetchMock)).toHaveLength(2);
  });

  it("asks for the community section only after the certificate is shown", async () => {
    const fetchMock = stubFetch(jsonResponse(reportFixture()), apiError("RATE_LIMITED", 429));
    setup();
    await headline();
    // Was 2 calls (the report and community). Then 3: the ecosystem record loads on its own, like community.
    // Now 4: the release list for the timeline (.kiro/specs/timeline-history) loads on its own too.
    // Now 5: the repository's own dependency list, inside the ecosystem card (.kiro/specs/own-dependencies).
    // Now 6: the code study card (.kiro/specs/code-study) reads its own report part when it is shown.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(6));
    expect(fetchMock.mock.calls.map((c) => c[0]).sort()).toEqual(["/api/autopsy", "/api/report/code", "/api/report/community", "/api/report/dependencies", "/api/report/ecosystem", "/api/report/timeline"]);
    const [url, init] = fetchMock.mock.calls.find((c) => c[0] === "/api/report/community")!;
    expect(url).toBe("/api/report/community");
    expect(JSON.parse(String(init?.body))).toEqual({ url: "https://github.com/acme/widget" });
    // A failed section never replaces the certificate: it shows its own error with a next step.
    expect(await screen.findByText(ERROR_COPY.RATE_LIMITED.headline)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Proof of Lifeacme/widget");
  });

  it("sends the user home, without asking again, when the repo was not found", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(apiError("REPO_NOT_FOUND", 404));
    const { onHome } = setup();

    await headline();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onHome).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["bad owner", "repo"],
    ["owner", "re po"],
    ["-owner", "repo"],
    ["a%2Fb", "repo"],
    ["owner", ".."],
  ])("shows INVALID_URL without calling the API for %j/%j", async (owner, repo) => {
    const fetchMock = stubFetch();
    setup(owner, repo);
    expect((await headline()).textContent).toBe(ERROR_COPY.INVALID_URL.headline);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cancels the request when the page goes away", async () => {
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        signal = init?.signal;
        return new Promise<Response>(() => {}); // never answers
      }),
    );
    const { unmount } = setup();
    await waitFor(() => expect(signal).toBeTruthy());
    expect(signal?.aborted).toBe(false);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
