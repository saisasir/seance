import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the ecosystem handler. The handler itself is tested in ecosystemService.test.ts.
const ecosystemHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ ecosystemHandler }));

describe("POST /api/report/ecosystem", () => {
  it("runs on the Node runtime and delegates the request to the ecosystem handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/ecosystem", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(ecosystemHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
