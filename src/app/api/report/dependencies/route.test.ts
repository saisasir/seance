import { describe, expect, it, vi } from "vitest";

// The route only hands the request to the dependencies handler. The service is tested in ownDependenciesService.test.ts.
const dependenciesHandler = vi.fn(async (_request: Request) => Response.json({ handled: true }, { status: 200 }));
vi.mock("@/server/instances", () => ({ dependenciesHandler }));

describe("POST /api/report/dependencies", () => {
  it("runs on the Node runtime and delegates to the handler", async () => {
    const route = await import("./route");
    expect(route.runtime).toBe("nodejs");
    const request = new Request("http://localhost/api/report/dependencies", { method: "POST", body: "{}" });
    const res = await route.POST(request);
    expect(dependenciesHandler).toHaveBeenCalledWith(request);
    expect(await res.json()).toEqual({ handled: true });
  });
});