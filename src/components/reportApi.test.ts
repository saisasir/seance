import { describe, expect, it, vi } from "vitest";
import { reportFixture, vitalsOnlyReportFixture } from "../../test/fixtures";
import { fetchReport } from "./reportApi";

const json = (body: unknown, status = 200) => () => Response.json(body, { status });
const apiError = (code: string, status: number) => json({ error: { code, message: "m" } }, status);
const text = (body: string, status: number) => () => new Response(body, { status });

const URL_OK = "https://github.com/acme/widget";
const run = (reply: () => Response | Promise<Response>) => fetchReport(URL_OK, { fetch: async () => reply() });

describe("fetchReport", () => {
  it("returns a validated report", async () => {
    const report = reportFixture();
    const result = await run(json(report));
    expect(result).toEqual({ ok: true, value: JSON.parse(JSON.stringify(report)) });
  });

  it("posts the URL as JSON and passes the abort signal along", async () => {
    const fetchMock = vi.fn(async () => json(reportFixture())());
    const controller = new AbortController();
    await fetchReport(URL_OK, { fetch: fetchMock, signal: controller.signal });

    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/autopsy");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ url: URL_OK });
    expect(init.signal).toBe(controller.signal);
  });

  it.each([
    ["INVALID_REQUEST", 400],
    ["INVALID_URL", 400],
    ["REPO_NOT_FOUND", 404],
    ["RATE_LIMITED", 429],
    ["GITHUB_RATE_LIMITED", 503],
    ["NETWORK_ERROR", 502],
    ["UPSTREAM_ERROR", 502],
    ["AI_FAILED", 502],
    ["INTERNAL_ERROR", 500],
  ])("maps the API error %s", async (code, status) => {
    expect(await run(apiError(code, status))).toEqual({ ok: false, error: { code } });
  });

  it("maps a rejected fetch to OFFLINE", async () => {
    const result = await fetchReport(URL_OK, {
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(result).toEqual({ ok: false, error: { code: "OFFLINE" } });
  });

  it.each([
    ["a 200 with the wrong shape", json({ vitals: {}, autopsy: {} })],
    ["a 200 that is not JSON", text("<html>", 200)],
    ["a 200 with an autopsy that breaks the schema", json({ ...reportFixture(), autopsy: { ...reportFixture().autopsy, confidence: "certain" } })],
    ["a 500 that is not JSON", text("Internal Server Error", 500)],
    ["a 504 from a proxy", text("Gateway Timeout", 504)],
    ["an unknown error code", apiError("TEAPOT", 418)],
  ])("maps %s to INTERNAL_ERROR", async (_name, reply) => {
    expect(await run(reply)).toEqual({ ok: false, error: { code: "INTERNAL_ERROR" } });
  });

  it("falls back to RATE_LIMITED for a bare 429 such as one from a proxy", async () => {
    expect(await run(text("Too Many Requests", 429))).toEqual({ ok: false, error: { code: "RATE_LIMITED" } });
  });

  it("refuses a report that links outside github.com", async () => {
    const report = reportFixture();
    const hostile = { ...report, vitals: { ...report.vitals, url: "javascript:alert(1)" } };
    expect(await run(json(hostile))).toEqual({ ok: false, error: { code: "INTERNAL_ERROR" } });

    const badFork = {
      ...report,
      vitals: { ...report.vitals, activeForks: [{ fullName: "a/b", url: "https://evil.example/a/b", pushedAt: report.vitals.fetchedAt }] },
    };
    expect(await run(json(badFork))).toEqual({ ok: false, error: { code: "INTERNAL_ERROR" } });
  });
});

// signal-depth: errors are { code, aiReason? } instead of a bare code (every expectation above was updated).
describe("fetchReport, signal-depth", () => {
  it("passes the AI failure reason along with AI_FAILED", async () => {
    const reply = json({ error: { code: "AI_FAILED", message: "m", reason: "QUOTA" } }, 502);
    expect(await run(reply)).toEqual({ ok: false, error: { code: "AI_FAILED", aiReason: "QUOTA" } });
  });

  it("ignores a reason on any other code", async () => {
    const reply = json({ error: { code: "UPSTREAM_ERROR", message: "m", reason: "QUOTA" } }, 502);
    expect(await run(reply)).toEqual({ ok: false, error: { code: "UPSTREAM_ERROR" } });
  });

  it("accepts a report without the coroner's notes", async () => {
    const report = vitalsOnlyReportFixture();
    expect(await run(json(report))).toEqual({ ok: true, value: JSON.parse(JSON.stringify(report)) });
  });

  it("refuses a report that says it has notes but has none", async () => {
    const report = { ...vitalsOnlyReportFixture(), aiAvailable: true, aiFailure: undefined };
    expect(await run(json(report))).toEqual({ ok: false, error: { code: "INTERNAL_ERROR" } });
  });
});
