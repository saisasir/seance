import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the check-up handler. The handler itself is tested in checkupHandler.test.ts.
const checkupHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ checkupHandler }));

describe("POST /api/checkup", () => {
  it("runs on the Node runtime with a long enough duration, and delegates to the handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    expect(route.maxDuration).toBe(60);
    const request = new Request("http://localhost/api/checkup", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(checkupHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
