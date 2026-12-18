## Why

Follow-up of tsedio/tsed#3523, second step of tsedio/tsed#3589. It builds on `direct-type-mapper-calls` (tsedio/tsed#3593), where the generated code calls the registered type mapper at each property, `compiler.mappers["String"](value, options)`, after an `isObjectID()` check limited to objects. For the built-in `PrimitiveMapper` and `DateMapper`, that call only returns the value, or its ISO string for a date, and a date still allocates the `{...options, options: {format}}` object that the built-in date mapper never reads.

The CPU profiles of the HTTP benchmark (v8.50.3, Node 26, see `reports/perf/platform-per-request-cost.md`) put `execMapper`, `isObjectID` and these allocations at about a third of the serializer time:

| Micro-benchmark (µs per call, best of 5, 2 rounds) | Before | Built-in mappers inlined | Gain |
| -------------------------------------------------- | -----: | -----------------------: | ---: |
| `serialize()` of 500 orders (3 items each)         |    343 |                      268 | -22% |
| `serialize()` of 1 order with 20 items             |   2.10 |                     1.36 | -35% |
| `deserialize()` of the `POST /orders` body         |   2.50 |                     1.29 | -48% |
| `deserialize()` of 500 orders                      |    326 |                      206 | -37% |

HTTP A/B with a prototype of the inlining (v8.50.3, Node 26, 4 alternated rounds, 95% CI, see `reports/perf/platform-per-request-cost.md`):

| Route                      | Fastify                           | Express                    | Koa                        |
| -------------------------- | --------------------------------- | -------------------------- | -------------------------- |
| `GET /orders?size=500`     | -97 ±20 µs CPU, +20.8% ±4.0 req/s | -81 ±43 µs, +15.8% ±7.3    | -76 ±12 µs, +19.3% ±4.3    |
| `POST /orders`             | -2.1 ±2.9 µs (noisy run)          | -1.85 ±0.74 µs, +4.4% ±1.6 | -1.28 ±0.65 µs, +3.2% ±1.6 |
| `GET /users/:id`, `/hello` | not significant                   | not significant            | not significant            |

## What Changes

- `JsonMapperCompiler` records, for each type mapper it can inline (`String`, `Number`, `Boolean`, and `Date` in the serializer), the function `syncTypeMappers()` registered for it when that function returns what the built-in conversion returns, and the mapper it was built from. `TypeMapperEntry` gains an optional `inline` flag that tells it.
- The generated code runs the built-in conversion inline behind a guard checked on each value: the value already has the target type (`typeof`, `instanceof Date`), it is not `NaN` for a number, the current `compiler.mappers[id]` is the recorded function, and the method the conversion depends on (`String`, `Number`, `Boolean`, or `serialize` for a date) is still the built-in one. Otherwise it calls the type mapper as `direct-type-mapper-calls` does, with the same options.

No public API changes, at runtime or in typings. The serialized and deserialized values, the errors (`CastError` for `NaN`, `RangeError` for an invalid date) and the calls to a custom or modified mapper are unchanged.

## Capabilities

### New Capabilities

- `json-mapper-builtin-inlining`: the generated mappers convert a primitive or a date with the built-in mapper inline, without changing the result or the use of a custom mapper.

### Modified Capabilities

<!-- None. -->

## Impact

- Code: `packages/specs/json-mapper/src/domain/JsonMapperCompiler.ts`, `JsonSerializer.ts`, `JsonDeserializer.ts`, and their specs. The generated source changes, so the `__snapshots__` of the generated mappers are updated.
- Behaviour: none for the values. A test that spies on `execMapper` would see fewer calls.
- Dependent suites to run: `json-mapper`, `schema`, `platform-params`, `platform-response-filter`, `platform-http`, the platforms, `mongoose` (ObjectId, `dynamicRef`), `temporal`.
