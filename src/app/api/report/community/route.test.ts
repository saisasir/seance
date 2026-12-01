import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the community handler. The handler itself is tested in communityService.test.ts.
const communityHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ communityHandler }));

describe("POST /api/report/community", () => {
  it("runs on the Node runtime and delegates the request to the community handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/community", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(communityHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
