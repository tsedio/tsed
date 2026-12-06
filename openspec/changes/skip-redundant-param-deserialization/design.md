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
3. `getJsonMapperTypes().get(type)` is an instance whose constructor is exactly `PrimitiveMapper`, whose method named after the type and whose `deserialize` are the ones of `PrimitiveMapper.prototype`.

A mapper registered under the type name as a string (`"Number"`) does not change the deserialization of the class: `JsonDeserializer.compile()` finds the entry of the class first (checked on the old code).

A subclass of `PrimitiveMapper`, a mapper registered with `@JsonMapper(Number)` or a method replaced on the instance or on the prototype fails the guard and falls back to `deserialize()`.

Alternative rejected: a fast path inside `JsonDeserializer.map()`. It would need the options mapped first (the store path), which is part of the cost, and it would change `deserialize()` for every caller.

## Risks / Trade-offs

- [`deserialize()` not called] Code or tests that spy on `deserialize()` for a primitive parameter see one call less → the returned value and the errors are the same.
- [Primitive object] `new Number(1)` has `typeof` `"object"`: not matched, deserialized as before.
