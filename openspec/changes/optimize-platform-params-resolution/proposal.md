## Why

Ts.ED on Fastify serves `GET /hello` at ~70% of raw Fastify (tsedio/tsed#3523). tsedio/tsed#3524 fixed the request id and the `onResponse` hook. tsedio/tsed#3536 made the pipeline of synchronous routes synchronous, but it gains only +1 to +2% req/s and changes the contract of `runInContext()` in `@tsed/di`, a breaking change.

On a route with parameters (`GET /users/:id?page=`), the remaining per-request cost is in the parameter resolution of `@tsed/platform-params`. A CPU profile of `PlatformParams.compileHandler()` on that route (two primitive parameters, `@Integer() @Min(1)`, one `@Default(1)`) gives, from `production` (v8.50.2):

| Lead given by the first profile                             | Checked                                                                                                                                                                                                                                             |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Promise.all([invoke, getArguments])` in `compileHandler()` | True. Built even when the controller instance is not a promise.                                                                                                                                                                                     |
| `getArg()` awaits every pipe, even a synchronous one        | True, and worse: `for await` over a plain array adds one more tick per pipe. 3 pipes per parameter, 2 awaits each.                                                                                                                                  |
| `json-mapper` options rebuilt on every `deserialize()`      | Partly. The options are copied twice, but most of the cost is `syncTypeMappers()`: every call probes the 14 registered type mappers (Date, primitives, Temporal types) for a conversion method. `deserialize()` runs twice per primitive parameter. |
| The AJV schema recompiled on every request                  | False. `AjvService` caches the validator by schema identity. What is paid per request is `compile(metadata, {customKeys: true})`: an options copy and a `JSON.stringify` cache key.                                                                 |

Micro-benchmark of the handler (µs per call, Node 26, same machine and session):

| Scenario                      | Before | `PlatformParams` | + `ValidationPipe` | + `json-mapper` |
| ----------------------------- | -----: | ---------------: | -----------------: | --------------: |
| `users` (path + query params) |   7.06 |             5.00 |               4.19 |       3.49–3.58 |
| body model (1 class param)    |   3.24 |             2.25 |               1.81 |            1.64 |
| no parameter                  |  0.069 |            0.054 |              0.055 |           0.055 |

## What Changes

- `PlatformParams.getArg()` iterates the pipes with a plain loop and awaits a pipe result only when it is a promise (or a thenable). It stays `async`: callers still get a promise, and a pipe error is still wrapped in `ParamValidationError`.
- `PlatformParams.compileHandler()` waits for the controller instance and the arguments with `Promise.all()` only when the instance is a promise (async factory, request-scoped provider with async dependencies). Otherwise it awaits the arguments alone. The returned handler stays `async`.
- `ValidationPipe` builds the options it passes to the validator (`schema`, `type`, `collectionType`) once per parameter. `compile()` already caches the schema forever, so the validator receives the same schema object as before.
- `JsonDeserializer` no longer probes every registered type mapper on each `map()` call to detect a mapper that gained or lost the method named after its type: the registered function checks for that method when it is called.

No public API changes, at runtime or in typings: no signature, return type or exported symbol changes, and `runInContext()` is not touched. `chain()`, `AnyToPromise.run()` and `MaybePromise` from tsedio/tsed#3536 are not used.

## Capabilities

### New Capabilities

- `platform-params-performance`: the parameter resolution costs less per request, with the same values, errors and async contract.

### Modified Capabilities

<!-- None: no requirement of an existing spec changes. -->

## Impact

- Code: `packages/platform/platform-params/src/builder/PlatformParams.ts`, `packages/platform/platform-params/src/pipes/ValidationPipe.ts`, `packages/specs/json-mapper/src/domain/JsonDeserializer.ts`, and their tests.
- Behaviour: a synchronous pipe no longer costs microtask ticks, so a handler with parameters resolves in fewer ticks. Values, errors and the order in which pipes and parameters run do not change.
- Out of scope: the middie plugin always registered on Fastify (point 4 of tsedio/tsed#3523), `runInContext()`, the response serialization.
