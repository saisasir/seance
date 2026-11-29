import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /api/ping", () => {
  it("returns exactly { ok: true } with no caching", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
  });
});
