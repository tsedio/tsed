## Context

`JsonMapperCompiler.compileMapper()` builds each model mapper with `new Function()`, and injects the `globals` as constants. `this.mappers` holds two kinds of entries:

- the compiled model mappers, keyed `Model:<random>:<groups>`;
- the type mappers, keyed `nameOf(model)`.

`addTypeMapper()` is the only writer of a type mapper entry. It is called:

- from the constructors (`Object`, `Array`, `Map`, `Set`, `ObjectId`);
- from `syncTypeMappers()`, which registers the types container on every `map()` call when an entry is outdated: mapper replaced, method changed, entry removed, or two models with the same name.

## Goals / Non-Goals

**Goals:**

- One call site per property in the generated code, which calls the registered type mapper itself.
- The same values, errors and options as `execMapper()`, including when a mapper is replaced or removed between two `map()` calls.

**Non-Goals:**

- Inlining the built-in conversions (`inline-builtin-json-mappers`, the next step).
- The date option objects (`{...options, options: {format}}`): unchanged at this step.
- The calls to compiled model mappers and to discriminators, and the per-item calls of the runtime collection mappers: they keep `execMapper()`.
- `syncTypeMappers()` on every call (tracked in tsedio/tsed#3579).

## Decisions

### A slot per type mapper, guarded by identity

`typeMapperFns` is a plain object owned by the compiler and injected once in the globals. `addTypeMapper(model, fn)` writes `typeMapperFns[id] = fn` next to `mappers[id] = fn`. Before the direct call, the generated code checks `mappers[id] === typeMapperFns[id]`. So a direct write to `this.mappers`, by a subclass for example, falls back to `execTypeMapper()`, which reads the current table, as `execMapper()` does today.

`removeTypeMapper()` deletes `mappers[id]` and sets `typeMapperFns[id]` to `removedTypeMapper`, a function that is never registered. The guard then fails. When nothing has registered the id again, `execTypeMapper()` throws the same `TypeError` as `execMapper()` today.

Two models with the same name (`Date` and `"Date"`) share the id. The last `addTypeMapper()` call wins in both tables, as it already does in `mappers`.

Rejected: no guard, calling `typeMapperFns[id]` alone. It is cheaper, but a direct write to `mappers` would be ignored. The guard costs one keyed load per value, and the measurements report both variants.

### A mapper table replaced by a subclass

The compiled mappers hold the `mappers` and `typeMapperFns` objects they were compiled with. A subclass can replace `this.mappers` with a new object. `syncTypeMappers()`, run by every `map()` call, compares `this.mappers` with the injected table. When they differ, it sets every slot of the old `typeMapperFns` to `removedTypeMapper`, so the compiled mappers fall back to the current table. It then injects the new table and a new `typeMapperFns`, holding the type mapper ids that the new table defines, for the next compiled mappers. The check costs one comparison per `map()` call.

### Which ids are called directly

The compiler decides when it writes the call:

- an id that has a slot in `typeMapperFns` gets the direct call;
- any other id gets `execMapper()`.

A type mapper added after a model was compiled is reached through `execMapper()` by that model, which stays correct.

The direct call is written at three kinds of call site:

- the property fillers;
- the collections (`Array`, `Set`, `Map`, with the item mapper id in the options);
- the additional properties of the deserializer.

The discriminator switch calls model mappers only, so it is unchanged.

### `isObjectID()` only for an object or a function

`isObjectID(v)` is `!!(v && v._bsontype)`. A primitive has no own `_bsontype`, so the generated code and `execMapper()` call `isObjectID()` only when `typeof v` is `"object"` or `"function"`. A polluted `String.prototype._bsontype` is not supported.

As in `execMapper()`, the ObjectID check comes first and the mapper table is read after it, and the marker is read once: an ObjectID is mapped to `value.toString()` in the generated code, and the fallback `execTypeMapper()` does not check it again.

### Options

The direct call passes the same options expression as `execMapper()`, so a custom mapper reads the same context.

## Risks / Trade-offs

- [The generated source is longer] → the snapshot tests of the generated mappers change. The source is only read when debugging a mapper.
- [A spy on `execMapper` sees fewer calls] → this is not a public contract.
- [A value expression is read several times] → the generated code reads a variable: the property variable (`__key`), or `value`, which holds `input[key]` for the additional properties (an accessor is read once).

## Results

Micro-benchmark (Node 26, macOS, µs per call, best of 5, 4 alternated rounds, mean gap with its 95% CI; models and payloads of the HTTP benchmark):

| Scenario                                  | Before | After | Gap         | Without the guard |
| ----------------------------------------- | -----: | ----: | ----------- | ----------------- |
| `serialize()` 500 orders (3 items each)   |    262 |   174 | -33.8% ±2.4 | -33.0% ±1.5       |
| `serialize()` 1 order (20 items)          |   2.08 |  1.25 | -39.9% ±1.5 | -39.2% ±1.1       |
| `deserialize()` `POST /orders` body       |   2.82 |  2.02 | -28.3% ±1.6 | -27.0% ±2.7       |
| `deserialize()` 500 orders                |    365 |   280 | -23.3% ±1.7 | -22.2% ±0.7       |
| `serialize()` 500 orders, custom `String` |    297 |   208 | -30.0% ±2.0 | -30.9% ±1.8       |
| `deserialize()` body, custom `String`     |   3.25 |  2.40 | -26.0% ±0.9 | -24.4% ±1.7       |

The guard costs nothing measurable, so it stays. A custom mapper gains as much as a built-in one.

HTTP A/B on Express, Koa and Fastify: see the pull request.
