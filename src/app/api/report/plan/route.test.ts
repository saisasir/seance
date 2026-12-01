import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the plan handler. The handler itself is tested in recoveryPlanService.test.ts.
const planHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ planHandler }));

describe("POST /api/report/plan", () => {
  it("runs on the Node runtime and delegates the request to the plan handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/plan", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(planHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
