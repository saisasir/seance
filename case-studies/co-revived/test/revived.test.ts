/**
 * What the revival adds on top of the original behavior. These cases were found by reading tj/co 4.6.0.
 * This file was also run against the original 2016 index.js: 10 of the 13 tests fail there (4 hang, 6 return a wrong
 * result or error). The other 3 pass on both versions and are regression guards: class instances left alone, an
 * uncaught throwing getter rejecting the result, and the 20,000-yield run. Comments that read "original:" say what
 * the 2016 code does.
 */
import { describe, expect, it } from "vitest";
import co from "../src/index";

describe("async functions (tj/co#313)", () => {
  it("yields an async function and resumes with its return value", async () => {
    // original: treated as a thunk, so the callback is never called and the promise never settles.
    const value = await co(function* () {
      const result = (yield async function () {
        return "done";
      }) as string;
      return result;
    });
    expect(value).toBe("done");
  });

  it("calls a yielded async function with the context", async () => {
    const ctx = { name: "ctx" };
    const value = await co.call(ctx, function* (this: unknown): Generator<unknown, unknown, unknown> {
      return yield async function (this: unknown) {
        return this;
      };
    });
    expect(value).toBe(ctx);
  });

  it("aggregates async functions inside arrays and objects", async () => {
    const value = await co(function* (): Generator<unknown, unknown, unknown> {
      return yield { a: async () => 1, list: [async () => 2, Promise.resolve(3)] };
    });
    expect(value).toEqual({ a: 1, list: [2, 3] });
  });

  it("rejects when a yielded async function rejects", async () => {
    await expect(
      co(function* () {
        yield async function () {
          throw new Error("async boom");
        };
      }),
    ).rejects.toThrow("async boom");
  });
});

describe("objects", () => {
  it("aggregates an object with no prototype", async () => {
    // original: `val.constructor` is undefined, so the object is rejected as an invalid yield, and building that
    // error message throws "Cannot convert object to primitive value".
    const input = Object.assign(Object.create(null) as Record<string, unknown>, { a: Promise.resolve(1), b: 2 });
    const out = (await co(function* (): Generator<unknown, unknown, unknown> {
      return yield input;
    })) as Record<string, unknown>;
    expect(out).toEqual({ a: 1, b: 2 });
    expect(Object.getPrototypeOf(out)).toBeNull();
  });

  it("keeps a __proto__ key as plain data and pollutes nothing", async () => {
    // original: `results["__proto__"] = value` replaces the prototype of the result.
    const input = JSON.parse('{"__proto__":{"polluted":true},"ok":1}') as Record<string, unknown>;
    const out = (await co(function* (): Generator<unknown, unknown, unknown> {
      return yield input;
    })) as Record<string, unknown>;
    expect(Object.keys(out)).toEqual(["__proto__", "ok"]);
    expect(Object.getOwnPropertyDescriptor(out, "__proto__")?.value).toEqual({ polluted: true });
    expect(out.polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("leaves class instances, dates, and maps alone (regression guard, the original does this too)", async () => {
    class Box {
      constructor(public inner: Promise<number>) {}
    }
    const box = new Box(Promise.resolve(1));
    const date = new Date();
    const map = new Map([["k", 1]]);
    const out = (await co(function* (): Generator<unknown, unknown, unknown> {
      return yield { box, date, map };
    })) as { box: Box; date: Date; map: Map<string, number> };
    expect(out.box).toBe(box);
    expect(out.date).toBe(date);
    expect(out.map).toBe(map);
  });
});

describe("yields that misbehave", () => {
  it("delivers a throwing `then` getter to the generator, which can catch it", async () => {
    // original: rejects the whole run instead of letting the generator catch it, and after the first yield the
    // exception escapes inside a promise callback, so the returned promise never settles.
    const bad = {
      get then(): never {
        throw new Error("getter boom");
      },
    };
    const message = await co(function* () {
      try {
        yield bad;
        return "no error";
      } catch (error) {
        return (error as Error).message;
      }
    });
    expect(message).toBe("getter boom");
  });

  it("rejects the returned promise when the generator does not catch a throwing getter", async () => {
    const bad = {
      get then(): never {
        throw new Error("getter boom");
      },
    };
    await expect(
      co(function* () {
        yield bad;
      }),
    ).rejects.toThrow("getter boom");
  });

  it("still reports an invalid yield when toString throws", async () => {
    // original: String(value) throws inside the error path, so the generator sees "toString boom" instead of the TypeError.
    class Hostile {
      toString(): string {
        throw new Error("toString boom");
      }
    }
    const error = await co(function* () {
      try {
        yield new Hostile();
        return undefined;
      } catch (err) {
        return err as Error;
      }
    });
    expect(error).toBeInstanceOf(TypeError);
    expect(error?.message).toContain("You may only yield");
    expect(error?.message).toContain("[object Object]");
  });

  it("resumes once when a non-standard thenable calls back twice", async () => {
    // original: both calls resume the generator, which can skip ahead past a later yield.
    const twice = {
      then(resolve: (value: unknown) => void) {
        resolve("first");
        resolve("second");
      },
    };
    const seen: unknown[] = [];
    await co(function* () {
      seen.push(yield twice);
      seen.push(yield new Promise((resolve) => setTimeout(() => resolve("later"), 5)));
    });
    expect(seen).toEqual(["first", "later"]);
  });

  it("rejects with the invalid-yield error when an iterator has no throw method", async () => {
    // original: calls the missing method and rejects with "gen.throw is not a function".
    const iterator = { next: () => ({ done: false, value: null }) };
    const error: unknown = await co(iterator).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TypeError);
    expect((error as Error).message).toContain("You may only yield");
  });
});

describe("long runs", () => {
  it("handles 20,000 sequential yields without growing a promise chain", async () => {
    const total = await co(function* () {
      let sum = 0;
      for (let i = 0; i < 20_000; i++) sum += (yield Promise.resolve(1)) as number;
      return sum;
    });
    expect(total).toBe(20_000);
  });
});
