# co-revived

A typed, dependency-free revival of [tj/co](https://github.com/tj/co) 4.6.0, the generator-based async control flow library for Node.js.

This is the Resurrection case study for Séance. Séance diagnosed `tj/co` as **dead, score 46/100** (see [`../co/DIAGNOSIS.md`](../co/DIAGNOSIS.md)): last human commit 2016-10-17, 14 pull requests open for up to 4,060 days, 777 forks, and a cause of death the coroner called "superseded by native language features". This package is the revival that diagnosis points to.

> **Status:** a case study inside the Séance repository. It is marked `private`, it is not published to npm, and it is not a fork on GitHub.

## Should you use it?

**For new code, no. Use `async`/`await`.** That is what killed `co`, and it is the right answer. See [Migrating away](#migrating-away) below.

**For existing code that still yields generators**, this is a drop-in replacement that keeps the original behavior and fixes real defects. Use it to keep that code running while you migrate.

## What stayed the same

`co(generator)` and `co(generatorFunction, ...args)` return a promise. `co.call(ctx, fn)` passes a context. `co.wrap(fn)` returns a function that returns a promise, and keeps the original on `__generatorFunction__`. A `yield` accepts promises, generators, generator functions, thunks (a function that takes a Node-style callback), arrays, and plain objects. Arrays and objects resolve in parallel and keep their order. A callback with more than one result gives an array. Anything else throws a `TypeError` at the `yield`.

The original 11 test files are ported to Vitest in [`test/compat.test.ts`](test/compat.test.ts), and all of them pass.

## What changed

| Change | Why |
| --- | --- |
| Written in TypeScript with types for `co`, `wrap`, and `Thunk` | The original shipped no types. |
| Yielding an `async` function works | On the original it is treated as a thunk, its callback is never called, and the promise never settles (tj/co#313). |
| Objects with no prototype are accepted | On the original they fail with "Cannot convert object to primitive value". |
| A `"__proto__"` key in a yielded object stays plain data | On the original it replaces the prototype of the result. |
| A throwing `then` getter reaches the generator, which can catch it | On the original it rejects the whole run. |
| A yielded value whose `toString` throws still gives the `TypeError` | On the original the error message itself throws. |
| A non-standard thenable that calls back twice resumes the generator once | On the original it resumes twice and can skip a later `yield`. |
| An iterator with no `throw` method gets the invalid-yield `TypeError` | On the original: "gen.throw is not a function". |

[`test/revived.test.ts`](test/revived.test.ts) holds 13 tests for these. Run against the original 2016 `index.js`, **10 of the 13 fail** (4 never settle, 6 return a wrong result or error). The other 3 pass on both versions and are regression guards.

## What it does not do

Open pull requests on `tj/co` ask for more than this revival delivers. These stay out on purpose:

- **Class instances inside a yielded object are left alone** (tj/co#327 asks to aggregate them). The original test suite requires this, so changing it would break the promise that the original kept.
- **No support for other iterables** (tj/co#332), no choice of Promise implementation (tj/co#295, #324), and no change to unhandled-rejection warnings (tj/co#312).
- **Yield types are `unknown`.** TypeScript cannot type what a generator receives from each `yield`, so you cast the result, for example `(yield fetchUser()) as User`. `async`/`await` has no such limit, which is one more reason to migrate.

## Migrating away

| With `co` | With `async`/`await` |
| --- | --- |
| `co(function* () { const a = yield p; return a; })` | `(async () => { const a = await p; return a; })()` |
| `co.wrap(function* (x) { ... })` | `async function (x) { ... }` |
| `yield [a, b]` | `await Promise.all([a, b])` |
| `yield { a, b }` | `const [ra, rb] = await Promise.all([a, b])` |
| `yield someGenerator()` | `await someAsyncFunction()` |
| `yield thunk` | `await util.promisify(fn)(...)` (it keeps only the first result when a callback has several) |
| `try { yield p } catch (e) {}` | `try { await p } catch (e) {}` |

## Run the tests

From the repository root:

```bash
npx vitest run case-studies
npx tsc --noEmit
```

## License

MIT. The original copyright notice is kept in [`LICENSE`](LICENSE), because this is a port of TJ Holowaychuk's work.
