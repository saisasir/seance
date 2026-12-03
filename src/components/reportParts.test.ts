import { describe, expect, it, vi } from "vitest";
import { reportPartsFor } from "./reportParts";

// reportPartsFor binds one repository to the loaders the report page hands to its sections.

const URL_IN = "https://github.com/acme/widget";

describe("reportPartsFor", () => {
  it("gives a community loader that posts the repository to /api/report/community", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 }));
    const parts = reportPartsFor(URL_IN, { fetch });
    const result = await parts.community?.(new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: "RATE_LIMITED" } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("/api/report/community");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ url: URL_IN });
  });

  it("gives a plan loader that posts the repository to /api/report/plan, and asks nothing until it is called", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: { code: "AI_FAILED", message: "x", reason: "QUOTA" } }, { status: 502 }));
    const parts = reportPartsFor(URL_IN, { fetch });
    expect(fetch).not.toHaveBeenCalled();
    const result = await parts.plan?.(new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: "AI_FAILED", aiReason: "QUOTA" } });
    expect(fetch.mock.calls[0]![0]).toBe("/api/report/plan");
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ url: URL_IN });
  });

  it("gives an ecosystem loader that posts the repository to /api/report/ecosystem", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 }));
    const result = await reportPartsFor(URL_IN, { fetch }).ecosystem?.(new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(fetch.mock.calls[0]![0]).toBe("/api/report/ecosystem");
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ url: URL_IN });
  });
  it("passes the section's abort signal to the request", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}, { status: 500 }));
    const controller = new AbortController();
    await reportPartsFor(URL_IN, { fetch }).plan?.(controller.signal);
    expect(fetch.mock.calls[0]![1].signal).toBe(controller.signal);
  });
});

describe("reportPartsFor: the code study", () => {
  it("posts the repository to /api/report/code, and asks nothing until it is called", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 }));
    const parts = reportPartsFor(URL_IN, { fetch });
    expect(fetch).not.toHaveBeenCalled();
    await parts.code?.(new AbortController().signal);
    expect(fetch.mock.calls[0]![0]).toBe("/api/report/code");
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ url: URL_IN });
  });

  it("posts the mode to /api/report/code/deep for a deeper study", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 }));
    const result = await reportPartsFor(URL_IN, { fetch }).codeMore?.("extensive", new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(fetch.mock.calls[0]![0]).toBe("/api/report/code/deep");
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ url: URL_IN, mode: "extensive" });
  });
});
