import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the timeline handler. The handler itself is tested in timelineService.test.ts.
const timelineHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ timelineHandler }));

describe("POST /api/report/timeline", () => {
  it("runs on the Node runtime and delegates the request to the timeline handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/timeline", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(timelineHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
