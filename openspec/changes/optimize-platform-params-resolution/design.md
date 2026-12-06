## Context

`PlatformParams.compileHandler()` returns the function every route with parameters runs per request. For each parameter, `getArg()` runs the pipes in priority order: `ParseExpressionPipe` (reads the value from the scope), `ValidationPipe` (casts a primitive with `deserialize()`, then validates with the `validator:service`, `AjvService` by default), `DeserializerPipe` (`deserialize()` with the parameter store). Only the validator is asynchronous (`AjvService.validate()` is `async`).

The constraints come from the issue and from `.agents/lessons.md`:

- no public API change, at runtime or in typings, and no change to `runInContext()`;
- an async API keeps its async contract: `getArg()`, `compile()` callbacks and the compiled handler still return promises;
- a fast path is guarded by identity, and falls back when something it cached may have changed.

## Goals / Non-Goals

**Goals:**

- Remove the work `platform-params` does per request that depends only on the parameter or that waits for nothing.
- Remove the per-call probe of every type mapper in `JsonDeserializer.map()`, which runs twice per primitive parameter.
- Measure the gain on `GET /users/:id` with the HTTP benchmark (`tools/benchmarks`), on Fastify and Express, with its confidence interval.

**Non-Goals:**

- Making synchronous routes run synchronously (tsedio/tsed#3536), or changing `runInContext()`.
- The middie plugin of the Fastify adapter, and the response serialization.
- `AjvService`: it does not recompile the schema. Its two `await`s are part of its public `async` method.

## Decisions

### 1. `getArg()`: await only a promise

`for await (const pipe of pipes)` over an array awaits each pipe object, then `await pipe.transform()` awaits each result: 6 ticks per parameter for 3 synchronous pipes. The loop becomes a plain `for`, and the result of a pipe is awaited only when it may be a thenable: an object or a function with a `then` property, own or inherited (`"then" in value`). `in` does not call a `then` accessor, so `await` still reads it once, and a thenable that also has a `subscribe()` method is still adopted (`isPromise()` of `@tsed/core` excludes those, so it is not used here). A primitive is never awaited: it cannot be adopted.

Kept: `getArg()` is still `async`, a synchronous throw or a rejection of a pipe is still wrapped by `ParamValidationError.from()`, pipes still run one after the other in the same order, and a pipe still receives the resolved value of the previous one.

Changed, on purpose: fewer microtask ticks before the handler runs. Nothing in Ts.ED waits on them; the platform suites (Express, Koa, Fastify) check it.

Alternative rejected: making `getArg()` synchronous when every pipe is (tsedio/tsed#3536). It changes the return type of public methods.

### 2. `compileHandler()`: `Promise.all()` only for a promised instance

For a singleton or a request-scoped provider whose dependencies are synchronous, `inj.invoke()` returns the instance. `Promise.all([instance, args])` then only adds an array and ticks. The handler applies the same check to the instance: an instance that may be a thenable keeps `Promise.all()` (so a rejection of either side is handled as before), otherwise it awaits the arguments alone. `getInstance()` is still called before `getArguments()`, so a synchronous throw of `invoke()` still skips the argument resolution.

### 3. `ValidationPipe`: options built once per parameter

`compile(metadata, {customKeys: true})` returns the schema from a cache that is never invalidated, but each call copies the options and builds a `JSON.stringify` key. `metadata.isClass` is a getter. The pipe keeps the `{schema, type, collectionType}` of a parameter in a module `WeakMap` keyed by the `JsonParameterStore`, and passes a copy to the validator on each call, so a validator that mutates its options cannot corrupt the cache. The class gains no member: no new public or protected surface.

Risk: a store whose `type` or `collectionType` changes after its first request. `compile()` already ignores such a change (its cache), and decorators run before the first request.

### 4. `JsonDeserializer`: check the conversion method when mapping

`syncTypeMappers()` runs on every `map()` and calls `hasTypeMapperChanged()` for the 14 registered mappers, which reads `mapper[name]` (a keyed load on several classes, the most expensive check of the loop) to detect a mapper that gained or lost its conversion method (`PrimitiveMapper.String`...). The registered function now reads `mapper[name]` when it is called and picks the conversion method or `deserialize()` then, so the entry never needs to be rebuilt for that reason, and `hasTypeMapperChanged()` returns `false`.

Kept: a mapper replaced in the container, an entry removed from or replaced in the compiler cache, and the conversion method replaced, removed or added between two calls are all followed as before (the existing tests cover each case). `JsonSerializer` is not changed.

Cost moved: one property read per mapped value of a type mapper, instead of 14 per `map()` call.

Changed, on purpose: a conversion method removed while one `map()` call runs makes the next values of that call fall back to `deserialize()` with the type, where the function registered before called the removed method and threw a `TypeError`. This is the behaviour between two calls, now applied within a call too.

## Risks / Trade-offs

- [Microtask ordering] Code that relied on the handler running a few ticks later → none found in the repository; the platform suites run as the check.
- [Error precedence when both sides fail] When an async factory rejects and a parameter fails too, `Promise.all()` keeps the first rejection. The argument now rejects a few ticks sooner, so with a factory that rejects at once the `ParamValidationError` now wins where the factory error won before (checked by running the new test on both codes). It was already a race: a factory that does real I/O lost it before too. The test checks that one of the two errors is returned and that no rejection is left unhandled, not which one.
- [Per-value probe in the deserializer] Large payloads of primitives pay one property read per value → measured by the `body model` micro-bench and the `orders-create` HTTP route.
- [Stale validation options] A parameter store changed after its first request → already not followed by `compile()`.

## Migration Plan

None: internal change. Rollback is a revert.

## Results

HTTP benchmark (`tools/benchmarks`), v8.50.2 from npm against this branch built locally, interleaved rounds of 5 s (warmup 2 s), 50 connections. Node v26.14.0, macOS on Apple M5, no CPU pinning: gaps under ~3% are not reliable.

| Platform   | Route                     | Rounds | req/s 8.50.2 | req/s branch | Δ req/s [95% CI]          | Δ CPU/req [95% CI]        |
| ---------- | ------------------------- | -----: | -----------: | -----------: | ------------------------- | ------------------------- |
| Fastify    | `GET /users/:id`          |     10 |       40,973 |       47,667 | **+16.0%** [+14.4; +17.5] | **+16.0%** [+14.7; +17.4] |
| Fastify    | `POST /orders` (20 items) |     10 |       24,926 |       25,573 | +2.1% [-0.1; +4.4] n.s.   | **+2.6%** [+1.3; +4.0]    |
| Koa        | `GET /users/:id`          |     10 |       36,368 |       38,810 | **+7.0%** [+5.2; +8.8]    | **+7.2%** [+5.5; +8.9]    |
| Express    | `GET /users/:id`          |     15 |       33,763 |       36,240 | **+4.6%** [+1.2; +8.1]    | **+5.4%** [+2.5; +8.4]    |
| fulmine.js | `GET /users/:id`          |     10 |       46,198 |       48,394 | +4.7% [-0.7; +10.4] n.s.  | **+7.2%** [+3.7; +10.9]   |

A first Express run of 10 rounds was inside the noise (+0.6% [-8.3; +10.3]); the 15-round run above narrows it. `POST /orders` checks that the per-value read of the conversion method in the deserializer costs nothing measurable on a body of 20 items.
