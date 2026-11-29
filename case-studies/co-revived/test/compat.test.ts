/**
 * The original tj/co 4.6.0 test suite (11 files), ported to Vitest and TypeScript with the same cases.
 * If one of these fails, the revival broke a promise the original kept.
 */
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import co, { wrap, type Thunk } from "../src/index";

const here = (name: string) => new URL(`../${name}`, import.meta.url);
const read = (name: string) => readFile(here(name), "utf8");

const sleep =
  (ms: number): Thunk =>
  (done) => {
    setTimeout(done, ms);
  };

/** A thunk that answers after 10 ms, or throws at call time when `thrown` is set. */
const get =
  (value: unknown, error?: unknown, thrown?: Error): Thunk =>
  (done) => {
    if (thrown) throw thrown;
    setTimeout(() => done(error, value), 10);
  };

function* work(): Generator<unknown, string, unknown> {
  yield sleep(50);
  return "yay";
}

describe("co(gen, args) (arguments.js)", () => {
  it("passes the rest of the arguments", async () => {
    await co(
      function* (num: number, str: string, arr: number[], obj: { value: number }, fun: () => void) {
        expect(num).toBe(42);
        expect(str).toBe("forty-two");
        expect(arr[0]).toBe(42);
        expect(obj.value).toBe(42);
        expect(fun).toBeInstanceOf(Function);
      },
      42,
      "forty-two",
      [42],
      { value: 42 },
      () => {},
    );
  });
});

describe("co(* -> yield []) (arrays.js)", () => {
  it("aggregates several promises", async () => {
    await co(function* () {
      const res = (yield [read("src/index.ts"), read("LICENSE"), read("package.json")]) as string[];
      expect(res).toHaveLength(3);
      expect(res[0]).toContain("export");
      expect(res[1]).toContain("MIT");
      expect(res[2]).toContain("devDependencies");
    });
  });

  it("is a no-op with no args", async () => {
    await co(function* () {
      const res = (yield []) as unknown[];
      expect(res).toHaveLength(0);
    });
  });

  it("supports an array of generators", async () => {
    await co(function* () {
      const val = yield [
        (function* () {
          return 1;
        })(),
      ];
      expect(val).toEqual([1]);
    });
  });
});

describe("co.call(this) (context.js)", () => {
  it("passes the context", async () => {
    const ctx = { some: "thing" };
    await co.call(ctx, function* (this: unknown) {
      expect(this).toBe(ctx);
    });
  });
});

describe.each([["co(fn*) with a generator function", work]])("%s (generator-functions.js and generators.js)", (_name, gen) => {
  it("wraps with co()", async () => {
    await co(function* () {
      expect(yield gen).toBe("yay");
      expect(yield gen).toBe("yay");
      expect(yield gen).toBe("yay");
      expect(yield [gen, gen, gen]).toEqual(["yay", "yay", "yay"]);
    });
  });

  it("catches errors", async () => {
    await expect(
      co(function* () {
        yield function* () {
          throw new Error("boom");
        };
      }),
    ).rejects.toThrow("boom");
  });
});

describe("yield <invalid> (invalid.js)", () => {
  it("throws a TypeError at the yield", async () => {
    await co(function* () {
      try {
        yield null;
        throw new Error("lol");
      } catch (err) {
        expect(err).toBeInstanceOf(TypeError);
        expect((err as Error).message).toContain("You may only yield");
      }
    });
  });
});

class Pet {
  something = () => {};
  constructor(public name: string) {}
}

describe("co(* -> yield {}) (objects.js)", () => {
  it("aggregates several promises", async () => {
    await co(function* () {
      const res = (yield { a: read("src/index.ts"), b: read("LICENSE"), c: read("package.json") }) as Record<string, string>;
      expect(Object.keys(res)).toHaveLength(3);
      expect(res.a).toContain("export");
      expect(res.b).toContain("MIT");
      expect(res.c).toContain("devDependencies");
    });
  });

  it("is a no-op with no args", async () => {
    await co(function* () {
      expect(Object.keys((yield {}) as object)).toHaveLength(0);
    });
  });

  it("ignores non-thunkable properties", async () => {
    await co(function* () {
      const foo = {
        name: { first: "tobi" },
        age: 2,
        address: read("LICENSE"),
        tobi: new Pet("tobi"),
        now: new Date(),
        falsey: false,
        nully: null,
        undefiney: undefined,
      };
      const res = (yield foo) as typeof foo & { address: string };
      expect(res.name.first).toBe("tobi");
      expect(res.age).toBe(2);
      expect(res.tobi.name).toBe("tobi");
      expect(res.now).toBe(foo.now);
      expect(res.falsey).toBe(false);
      expect(res.nully).toBeNull();
      expect(res.undefiney).toBeUndefined();
      expect(res.address).toContain("MIT");
    });
  });

  it("preserves key order", async () => {
    const timed =
      (ms: number): Thunk =>
      (cb) => {
        setTimeout(cb, ms);
      };
    await co(function* () {
      const before = { sun: timed(30), rain: timed(20), moon: timed(10) };
      const after = (yield before) as object;
      expect(Object.keys(after).join(",")).toBe(Object.keys(before).join(","));
    });
  });
});

describe("co(* -> yield <promise>) (promises.js)", () => {
  const getPromise = (value: unknown, error?: Error) =>
    new Promise((resolve, reject) => (error ? reject(error) : resolve(value)));

  it("works with one promise", async () => {
    await co(function* () {
      expect(yield getPromise(1)).toBe(1);
    });
  });

  it("works with several promises", async () => {
    await co(function* () {
      const a = yield getPromise(1);
      const b = yield getPromise(2);
      const c = yield getPromise(3);
      expect([a, b, c]).toEqual([1, 2, 3]);
    });
  });

  it("throws on a rejection and resumes", async () => {
    await co(function* () {
      let error: Error | undefined;
      try {
        yield getPromise(1, new Error("boom"));
      } catch (err) {
        error = err as Error;
      }
      expect(error?.message).toBe("boom");
      expect(yield getPromise(1)).toBe(1);
    });
  });

  it("returns a real Promise when a non-standard promise-like is yielded", () => {
    const result = co(function* () {
      yield { then() {} };
    });
    expect(result).toBeInstanceOf(Promise);
  });

  it("resolves a plain function's return value", async () => {
    await expect(co(() => 1)).resolves.toBe(1);
    await expect(co(() => Promise.resolve(1))).resolves.toBe(1);
    await expect(co(() => Promise.reject(1))).rejects.toBe(1);
    await expect(
      co(() => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});

describe("co() recursion (recursion.js)", () => {
  it("aggregates arrays within arrays", async () => {
    await co(function* () {
      const res = (yield [read("src/index.ts"), [read("LICENSE"), read("package.json")]]) as [string, [string, string]];
      expect(res).toHaveLength(2);
      expect(res[0]).toContain("export");
      expect(res[1][0]).toContain("MIT");
      expect(res[1][1]).toContain("devDependencies");
    });
  });

  it("aggregates objects within objects", async () => {
    await co(function* () {
      const res = (yield { 0: read("src/index.ts"), 1: { 0: read("LICENSE"), 1: read("package.json") } }) as Record<
        number,
        any
      >;
      expect(res[0]).toContain("export");
      expect(res[1][0]).toContain("MIT");
      expect(res[1][1]).toContain("devDependencies");
    });
  });
});

describe("co(* -> yield fn(done)) (thunks.js)", () => {
  it("works with no yields", async () => {
    await co(function* () {});
  });

  it("works with one yield and several yields", async () => {
    await co(function* () {
      expect(yield get(1)).toBe(1);
      const [a, b, c] = [yield get(1), yield get(2), yield get(3)];
      expect([a, b, c]).toEqual([1, 2, 3]);
    });
  });

  it("returns an array for a callback with many arguments", async () => {
    const exec: Thunk = (done) => done(null, "stdout", "stderr");
    await co(function* () {
      expect(yield exec).toEqual(["stdout", "stderr"]);
    });
  });

  it("catches a throwing function", async () => {
    await co(function* () {
      try {
        yield get(1, null, new Error("boom"));
        throw new Error("should not get here");
      } catch (err) {
        expect((err as Error).message).toBe("boom");
      }
    });
  });

  it("catches only the first error when one is passed and then thrown", async () => {
    await expect(
      co(function* () {
        yield (done: (e?: unknown) => void) => {
          done(new Error("first"));
          throw new Error("second");
        };
      }),
    ).rejects.toThrow("first");
  });

  it("throws on a passed error and resumes", async () => {
    await co(function* () {
      let error: Error | undefined;
      try {
        yield get(1, new Error("boom"));
      } catch (err) {
        error = err as Error;
      }
      expect(error?.message).toBe("boom");
      expect(yield get(1)).toBe(1);
    });
  });

  it("works with nested co() calls", async () => {
    const hit: string[] = [];
    const three = async (label: string) =>
      co(function* () {
        hit.push(label);
        expect([yield get(1), yield get(2), yield get(3)]).toEqual([1, 2, 3]);
      });
    await co(function* () {
      hit.push("one");
      yield three("two");
      yield three("three");
      yield three("four");
      expect(hit).toEqual(["one", "two", "three", "four"]);
    });
  });

  it("returns values, also from nested co()", async () => {
    const res = await co(function* () {
      const other = (yield co(function* () {
        return [yield get(4), yield get(5), yield get(6)];
      })) as number[];
      return [yield get(1), yield get(2), yield get(3), ...other];
    });
    expect(res).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("throws when yielding neither a function nor a promise", async () => {
    const errors: string[] = [];
    await co(function* () {
      for (let i = 0; i < 2; i++) {
        try {
          yield "something";
        } catch (err) {
          errors.push((err as Error).message);
        }
      }
    });
    expect(errors).toHaveLength(2);
    for (const message of errors) expect(message).toContain("yield a function, promise, generator, array, or object");
  });

  it("throws future, immediate, and first-invocation errors", async () => {
    await expect(
      co(function* () {
        yield get(1);
        yield get(2, null, new Error("fail"));
        throw new Error("unreachable");
      }),
    ).rejects.toThrow("fail");
    await expect(
      co(function* () {
        yield get(1);
        yield get(2, new Error("fail"));
        throw new Error("unreachable");
      }),
    ).rejects.toThrow("fail");
    await expect(
      co(function* () {
        throw new Error("fail");
      }),
    ).rejects.toThrow("fail");
  });
});

describe("co.wrap(fn*) (wrap.js)", () => {
  it("passes context", async () => {
    const ctx = { some: "thing" };
    await wrap(function* (this: unknown) {
      expect(this).toBe(ctx);
    }).call(ctx);
  });

  it("passes arguments", async () => {
    await wrap(function* (a: number, b: number, c: number) {
      expect([a, b, c]).toEqual([1, 2, 3]);
    })(1, 2, 3);
  });

  it("exposes the underlying generator function", () => {
    const wrapped = wrap(function* (_a: number) {});
    expect(Function.prototype.toString.call(wrapped.__generatorFunction__)).toMatch(/^function\s*\*/);
  });

  it("is also reachable as co.wrap", () => {
    expect(co.wrap).toBe(wrap);
  });
});
