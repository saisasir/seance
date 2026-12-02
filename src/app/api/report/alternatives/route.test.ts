import { describe, expect, it, vi } from "vitest";
// The route only hands the request to the alternatives handler. The service is tested in alternativesService.test.ts.
const alternativesHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ alternativesHandler }));
describe("POST /api/report/alternatives", () => {
  it("runs on the Node runtime and delegates the request to the alternatives handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/alternatives", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(alternativesHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});
