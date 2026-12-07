## Context

The pipes of a parameter run in priority order: `ParseExpressionPipe`, `ValidationPipe`, `DeserializerPipe`. For a primitive parameter, `ValidationPipe.coerceTypes()` casts the value with `deserialize(value, {type: metadata.type})` (a `CastError` keeps the raw value), validates it, then `DeserializerPipe` calls `deserialize(value, {useAlias: true, store: param, ...options})`.

With a store, `JsonDeserializer` takes the type from `store.getBestType()`, drops the caller `types`, `groups` and `useAlias`, compiles the type mapper of the type and calls it. For `Number`, `String` and `Boolean` the built-in `PrimitiveMapper` returns `+data`, `"" + data` and the boolean: the identity for a value already of that type, except `Number(NaN)`, which throws a `CastError`. A top-level primitive runs no hook and no alias.

## Goals / Non-Goals

**Goals:** skip the second `deserialize()` only when its result is provably the input.

**Non-Goals:** the first cast in `ValidationPipe`; `BigInt`, `Date` and other types; the type mapper sync of json-mapper (lead 1 of tsedio/tsed#3579).

## Decisions

### Guard by identity, checked on each call

The fast path runs only when all of these hold, checked on every call so that a change between two requests is followed:

1. `param.collectionType` is empty;
2. `param.getBestType()` is `Number`, `String` or `Boolean`, and `typeof value` is the matching primitive; a `Number` value is not `NaN`;
3. `getJsonMapperTypes().get(type)` is an instance whose constructor is exactly `PrimitiveMapper`, whose method named after the type and whose `deserialize` are the ones `PrimitiveMapper.prototype` had when the module was loaded (read once: comparing with the live prototype would let a method replaced on it pass).

A mapper registered under the type name as a string (`"Number"`) does not change the deserialization of the class: `JsonDeserializer.compile()` finds the entry of the class first (checked on the old code).

A subclass of `PrimitiveMapper`, a mapper registered with `@JsonMapper(Number)` or a method replaced on the instance or on the prototype fails the guard and falls back to `deserialize()`.

Alternative rejected: a fast path inside `JsonDeserializer.map()`. It would need the options mapped first (the store path), which is part of the cost, and it would change `deserialize()` for every caller.

## Risks / Trade-offs

- [`deserialize()` not called] Code or tests that spy on `deserialize()` for a primitive parameter see one call less → the returned value and the errors are the same.
- [Primitive object] `new Number(1)` has `typeof` `"object"`: not matched, deserialized as before.

## Results

Micro-benchmark of the users handler (path + query parameters), against tsedio/tsed#3578: 3.47 → 2.25 µs per call (-35%). Body model (one class parameter): unchanged (1.62 → 1.63 µs).

HTTP benchmark (`tools/benchmarks`), tsedio/tsed#3578 (`8d19097329`) against this branch, both built locally, interleaved rounds of 5 s (warmup 2 s), 50 connections. Node v26.14.0, macOS on Apple M5, no CPU pinning: gaps under ~3% are not reliable.

| Platform   | Route            | Rounds | req/s #3578 | req/s branch | Δ req/s [95% CI]          | Δ CPU/req [95% CI]        |
| ---------- | ---------------- | -----: | ----------: | -----------: | ------------------------- | ------------------------- |
| Fastify    | `GET /users/:id` |     10 |      48,496 |       55,642 | **+14.7%** [+13.7; +15.7] | **+14.7%** [+13.8; +15.7] |
| Koa        | `GET /users/:id` |     10 |      39,453 |       42,781 | **+7.8%** [+5.5; +10.2]   | **+7.7%** [+5.5; +10.0]   |
| Express    | `GET /users/:id` |     15 |      36,080 |       37,885 | **+5.6%** [+4.1; +7.2]    | **+5.6%** [+4.1; +7.2]    |
| fulmine.js | `GET /users/:id` |     10 |      56,102 |       60,173 | **+7.4%** [+6.3; +8.4]    | **+7.3%** [+6.3; +8.2]    |
