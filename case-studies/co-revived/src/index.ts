/**
 * co, revived.
 *
 * A typed, dependency-free port of tj/co 4.6.0 (MIT, last human commit 2016-10-17). It keeps the original behavior:
 * `co` runs a generator and turns every `yield` into a promise. See ../README.md for what changed and why.
 */

/** A Node-style function that takes a callback: `(error, result)`. With more than one result, `co` returns an array. */
export type Thunk = (callback: (error?: unknown, ...results: unknown[]) => void) => unknown;

const YIELD_ERROR =
  "You may only yield a function, promise, generator, array, or object, but the following object was passed: ";

/**
 * Runs a generator (or a generator function) and returns a promise for its return value.
 * Each `yield` accepts a promise, thenable, generator, generator function, async function, thunk,
 * array, or plain object. Arrays and objects resolve all of their yieldable members in parallel.
 * Anything else becomes a TypeError thrown at the `yield`, which the generator may catch.
 *
 * Pass a context with `co.call(ctx, fn)`. A function that is not a generator resolves to its return value.
 */
export function co<T>(generator: Generator<unknown, T, any>): Promise<T>;
export function co<A extends unknown[], T>(fn: (...args: A) => Generator<unknown, T, any>, ...args: A): Promise<T>;
export function co<A extends unknown[], T>(fn: (...args: A) => T, ...args: A): Promise<Awaited<T>>;
export function co<T>(value: T): Promise<Awaited<T>>;
export function co(this: unknown, subject: unknown, ...args: unknown[]): Promise<unknown> {
  const ctx: unknown = this;

  // Everything runs inside one promise, so long loops do not build a promise chain (tj/co#180).
  return new Promise((resolve, reject) => {
    let started: unknown = subject;
    if (typeof started === "function") started = (started as (...a: unknown[]) => unknown).apply(ctx, args);
    if (!isIterator(started)) {
      resolve(started);
      return;
    }
    const iterator = started;

    function onFulfilled(result?: unknown): void {
      run(() => iterator.next(result));
    }

    function onRejected(error: unknown): void {
      run(() => throwInto(iterator, error));
    }

    function run(resume: () => IteratorResult<unknown>): void {
      let step: IteratorResult<unknown>;
      try {
        step = resume();
      } catch (error) {
        reject(error);
        return;
      }
      if (step.done) {
        resolve(step.value);
        return;
      }

      let pending: PromiseLike<unknown> | undefined;
      try {
        const converted = toPromise(step.value, ctx);
        if (isThenable(converted)) pending = converted;
      } catch (error) {
        // A failed conversion reaches the generator like a rejected promise, so it can catch it.
        onRejected(error);
        return;
      }
      if (pending) {
        // Promise.resolve adopts a non-standard thenable once, even if it calls back twice.
        Promise.resolve(pending).then(onFulfilled, onRejected);
        return;
      }
      onRejected(new TypeError(YIELD_ERROR + describe(step.value)));
    }

    onFulfilled();
  });
}

/**
 * Wraps a generator function into a function that returns a promise.
 * The original generator function stays available as `__generatorFunction__`.
 */
export function wrap<A extends unknown[], T>(
  fn: (...args: A) => Generator<unknown, T, any>,
): ((this: unknown, ...args: A) => Promise<T>) & { __generatorFunction__: typeof fn } {
  function createPromise(this: unknown, ...args: A): Promise<T> {
    return co.call(this, fn.apply(this, args)) as Promise<T>;
  }
  createPromise.__generatorFunction__ = fn;
  return createPromise;
}
co.wrap = wrap;

export default co;

// ---- Converting a yielded value into a promise ----

function toPromise(value: unknown, ctx: unknown): unknown {
  if (!value) return value;
  if (isThenable(value)) return value;
  if (isGeneratorFunction(value) || isGenerator(value)) return co.call(ctx, value as Generator);
  if (typeof value === "function") {
    return isAsyncFunction(value) ? Promise.resolve().then(() => value.call(ctx)) : thunkToPromise(value as Thunk, ctx);
  }
  if (Array.isArray(value)) return Promise.all(value.map((item) => toPromise(item, ctx)));
  if (isPlainObject(value)) return objectToPromise(value, ctx);
  return value;
}

function thunkToPromise(fn: Thunk, ctx: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    fn.call(ctx, (error, ...results) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(results.length > 1 ? results : results[0]);
    });
  });
}

function objectToPromise(source: Record<string, unknown>, ctx: unknown): Promise<Record<string, unknown>> {
  const results: Record<string, unknown> = Object.getPrototypeOf(source) === null ? Object.create(null) : {};
  const pending: Promise<void>[] = [];

  for (const key of Object.keys(source)) {
    const converted = toPromise(source[key], ctx);
    if (isThenable(converted)) {
      // Define the key now so the result keeps the order of the source object.
      setOwn(results, key, undefined);
      pending.push(Promise.resolve(converted).then((value) => setOwn(results, key, value)));
    } else {
      setOwn(results, key, converted);
    }
  }
  return Promise.all(pending).then(() => results);
}

/** Defines an own property. A plain assignment of "__proto__" would swap the prototype of the result instead. */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
}

// ---- Checks ----

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function isIterator(value: unknown): value is Iterator<unknown, unknown, unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { next?: unknown }).next === "function"
  );
}

function isGenerator(value: unknown): value is Generator {
  return isIterator(value) && typeof (value as { throw?: unknown }).throw === "function";
}

function constructorName(value: unknown): string | undefined {
  return (value as { constructor?: { name?: string } }).constructor?.name;
}

function isGeneratorFunction(value: unknown): boolean {
  return typeof value === "function" && constructorName(value) === "GeneratorFunction";
}

function isAsyncFunction(value: unknown): value is (this: unknown) => unknown {
  return typeof value === "function" && constructorName(value) === "AsyncFunction";
}

/** A plain object has Object.prototype or no prototype. Class instances, dates, and maps are left alone. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function throwInto(iterator: Iterator<unknown, unknown, unknown>, error: unknown): IteratorResult<unknown> {
  if (typeof iterator.throw === "function") return iterator.throw(error);
  throw error;
}

/** String(value) can throw for odd objects. The error message must never be the thing that fails. */
function describe(value: unknown): string {
  try {
    return String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}
