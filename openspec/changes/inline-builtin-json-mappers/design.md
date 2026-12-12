## Context

`JsonMapperCompiler` generates one arrow function per model and groups (`createMapper()`), compiled with `new Function()` and the `globals`. Since `direct-type-mapper-calls` (tsedio/tsed#3593), a property whose type has a type mapper is written by `JsonMapperCompiler.mapperCall()` as an `isObjectID()` check on objects, then `compiler.mappers["<id>"](value, options)`: the current mapper table is read at each call. This change adds the inline conversion in front of that expression (written `<call>` below).

`syncTypeMappers()` runs at the start of every `map()` call. It registers again the type mapper of a model when the mapper was replaced, when its `serialize` or conversion method changed (serializer), or when its entry was replaced or removed from the table. For an unchanged `PrimitiveMapper` or `DateMapper`, the serializer registers a fast function (`createTypeMapper()`): `(value) => typeof value !== "object" ? conversion.call(mapper, value) : value`, with the conversion read at registration, and `(value) => mapper.serialize(value)`, which reads `serialize` on each call. The deserializer registers, for any mapper, a function that reads the conversion method on each call and calls `deserialize()` when there is none.

## Goals / Non-Goals

**Goals:**

- Remove the type mapper call and the option objects for a primitive or a date mapped by an unchanged built-in mapper.
- Keep the values, the errors and the calls to custom or modified mappers identical, including a mapper replaced between two `map()` calls.

**Non-Goals:**

- The `{...options, self: input}` copy per object: `self` is public (`JsonHookContext.self`, mongoose `dynamicRef`).
- `syncTypeMappers()` itself, still run on every call (tracked in tsedio/tsed#3579).
- Inlining a date in the deserializer: `new Date(value)` is the work itself.

## Decisions

### Guard by identity, checked on each value

For each type it can inline, the compiler keeps a state object `{fn, mapper, builtin}`, injected once in the globals as `inline<Id>`. When `syncTypeMappers()` registers a type mapper, it sets `fn` to the registered function if its entry is flagged `inline`, `null` otherwise, and `mapper` to the mapper. `builtin` is the built-in method the inline conversion depends on.

- Serializer: an entry is flagged when `createTypeMapper()` built a fast function (exact class, original `serialize` and conversion methods).
- Deserializer: every entry is flagged. The registered function calls the conversion method of the mapper whenever it is a function, so the per-value method check is enough, for a subclass of `PrimitiveMapper` too.

The generated code reads, for a `String` property:

```js
__name = typeof __name === "string" && compiler.mappers["String"] === inlineString.fn && inlineString.mapper.String === inlineString.builtin ? __name : <call>;
```

and for a date in the serializer:

```js
__createdAt =
  __createdAt instanceof Date && !__createdAt._bsontype && compiler.mappers["Date"] === inlineDate.fn && inlineDate.mapper.serialize === inlineDate.builtin
    ? inlineDate.mapper.serialize(__createdAt)
    : <call with {...options, options: {format: "date-time"}}>;
```

The inline branch returns what the registered function would return:

- `compiler.mappers[id]` is read for each value, as `<call>` does, so a direct write, a replaced table or a removed mapper, even during a mapping, makes the guard fail.
- The method is read for each value, so a conversion method or a `serialize()` replaced during a mapping is called as the registered function would call it. For the serializer primitives, whose function holds the conversion read at registration, the check fails and the function returns the same value as before.
- `NaN` fails `v === v` and reaches the mapper and its `CastError`. A date marked as an ObjectID (`_bsontype`) reaches the ObjectID check of `<call>`.

Rejected:

- A version flag set at registration only: it misses a direct write to `mappers` and a method replaced in place.
- Recomputing the eligibility once per `map()` call, without the per-value method check: a conversion method removed during a mapping must make the next values fall back to `deserialize()` in the deserializer (documented in `createTypeMapperEntry()`).
- Exporting the private `toISO()` of `DateMapper`: calling `mapper.serialize()` once the guard proved it is the built-in one keeps the public API unchanged; V8 inlines this monomorphic call.

## Risks / Trade-offs

- [Generated source changes] → the snapshot tests of the generated mappers change. Reviewers read the new snapshots.
- [A spy on a type mapper sees fewer calls] → no public contract; noted in the changelog.
- [Five property reads per value] → the table lookup stays, the call, the ObjectID check and the date options go (measured below).

## Results

Node 26, macOS, machine load between 3 and 10 (other sessions): the intervals are wide.

Micro-benchmark (`zz-perf.spec.ts`, µs per call, median of 4 alternated rounds, gap with its 95% interval):

| Scenario                            | production | step 1 | step 2 |  step 2 vs production |      step 2 vs step 1 |
| ----------------------------------- | ---------: | -----: | -----: | --------------------: | --------------------: |
| serialize 500 orders                |     492.08 | 343.47 | 322.35 | -34.1% [-36.9; -31.3] |    -5.8% [-8.6; -3.0] |
| serialize 1 order (20 items)        |       2.95 |   1.66 |   1.59 | -46.1% [-48.9; -43.2] |    -4.1% [-8.1; +0.2] |
| deserialize POST body (20 items)    |       3.89 |   2.62 |   1.65 | -54.6% [-66.0; -39.3] | -32.5% [-49.1; -10.4] |
| deserialize 500 orders              |     576.30 | 418.02 | 333.25 | -41.9% [-45.3; -38.3] | -20.0% [-23.3; -16.5] |
| serialize 500 orders, custom String |     541.74 | 393.38 | 370.46 | -31.6% [-33.7; -29.6] |    -6.4% [-8.2; -4.5] |
| deserialize body, custom String     |       4.61 |   3.37 |   2.57 | -43.8% [-45.2; -42.3] | -22.6% [-26.0; -19.0] |

HTTP A/B (6 alternated rounds, 50 connections, 5 s, 8.50.4 with the built `lib/esm/domain` of each step), step 2 against step 1:

| Route                  | Express                                          | Koa                                        | Fastify                                    |
| ---------------------- | ------------------------------------------------ | ------------------------------------------ | ------------------------------------------ |
| `GET /orders?size=500` | +1.6% req/s [-1.6; +4.8], CPU +1.5% [-0.8; +3.9] | +2.2% [-1.6; +6.1], CPU +1.9% [-1.4; +5.3] | -0.7% [-6.3; +5.2], CPU +2.3% [+0.2; +4.3] |
| `POST /orders`         | -1.4% [-5.3; +2.8], CPU -0.7% [-3.0; +1.6]       | +1.4% [-4.3; +7.4], CPU +0.7% [-2.3; +3.8] | +5.0% [-0.5; +10.8], CPU +3.5% [0.0; +7.0] |

Step 2 against 8.50.4: `GET /orders?size=500` +16.1% req/s on Express, +20.5% on Koa, +11.9% on Fastify; `POST /orders` +2.2% to +7.2%, not significant except the CPU on Express (+3.1%).

The gain over step 1 is clear on the deserializer in isolation and small on the serializer, whose built-in type mappers were already inlinable calls after step 1. Per request it stays within 1 to 3%, at the edge of what this machine can measure.
