import { describe, expect, it } from "vitest";
import { SlidingWindowRateLimiter } from "./rateLimit";
import { TtlCache } from "./ttlCache";

const clock = (start = 0) => {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};

describe("TtlCache", () => {
  it("returns values until the TTL passes", () => {
    const c = clock();
    const cache = new TtlCache<string>(1000, 10, c.now);
    cache.set("a", "1");
    c.advance(999);
    expect(cache.get("a")).toBe("1");
    c.advance(1);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("evicts the oldest entry when full", () => {
    const cache = new TtlCache<number>(1000, 2, clock().now);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
  });
});

describe("SlidingWindowRateLimiter", () => {
  it("allows 10 per minute per key, then reports when to retry", () => {
    const c = clock();
    const limiter = new SlidingWindowRateLimiter(10, 60_000, c.now);
    for (let i = 0; i < 10; i++) {
      expect(limiter.check("1.1.1.1")).toEqual({ allowed: true });
      c.advance(1000);
    }
    // First hit was at t=0, now t=10000: retry in 50 s.
    expect(limiter.check("1.1.1.1")).toEqual({ allowed: false, retryAfterSeconds: 50 });
    expect(limiter.check("2.2.2.2")).toEqual({ allowed: true });
  });

  it("frees a slot once the oldest request leaves the window", () => {
    const c = clock();
    const limiter = new SlidingWindowRateLimiter(2, 60_000, c.now);
    limiter.check("ip");
    c.advance(30_000);
    limiter.check("ip");
    expect(limiter.check("ip").allowed).toBe(false);
    c.advance(30_000);
    expect(limiter.check("ip").allowed).toBe(true);
    expect(limiter.check("ip").allowed).toBe(false);
  });
});
