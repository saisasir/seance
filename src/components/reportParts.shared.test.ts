import { describe, expect, it, vi } from "vitest";
import { reportPartsFor, sharedLoader } from "./reportParts";

// The timeline loader, and one request per page for the parts several cards read (.kiro/specs/timeline-history).
const URL_IN = "https://github.com/acme/widget";
const fail = () => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 });

describe("reportPartsFor: timeline and shared loaders", () => {
  it("gives a timeline loader that posts the repository to /api/report/timeline", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => fail());
    const result = await reportPartsFor(URL_IN, { fetch }).timeline?.(new AbortController().signal);
    expect(result).toEqual({ ok: false, error: { code: "RATE_LIMITED" } });
    expect(fetch.mock.calls[0]![0]).toBe("/api/report/timeline");
    expect(JSON.parse(String(fetch.mock.calls[0]![1].body))).toEqual({ url: URL_IN });
  });
  it("sends one request for several callers, and asks again after a failure", async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => fail());
    const parts = reportPartsFor(URL_IN, { fetch });
    await Promise.all([parts.ecosystem?.(new AbortController().signal), parts.ecosystem?.(new AbortController().signal)]);
    expect(fetch).toHaveBeenCalledTimes(1);
    await parts.ecosystem?.(new AbortController().signal);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("is not stopped by one caller's abort signal", async () => {
    const calls: AbortSignal[] = [];
    const load = sharedLoader(async (signal) => {
      calls.push(signal);
      return { ok: true as const, value: 1 };
    });
    const first = new AbortController();
    const p = load(first.signal);
    first.abort();
    expect(await p).toEqual({ ok: true, value: 1 });
    expect(calls[0]!.aborted).toBe(false);
    expect(await load(new AbortController().signal)).toEqual({ ok: true, value: 1 });
    expect(calls).toHaveLength(1);
  });
});
