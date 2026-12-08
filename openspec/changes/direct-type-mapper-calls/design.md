## Context

`JsonMapperCompiler.compileMapper()` builds each model mapper with `new Function()`, and injects the `globals` as constants. `this.mappers` holds two kinds of entries:

- the compiled model mappers, keyed `Model:<random>:<groups>`;
- the type mappers, keyed `nameOf(model)`, registered by `addTypeMapper()`: from the constructors (`Object`, `Array`, `Map`, `Set`, `ObjectId`) and from `syncTypeMappers()`, which registers the types container on every `map()` call when an entry is outdated.

`execMapper(id, value, options)` checks `isObjectID(value)`, then calls `this.mappers[id](value, options)`. Its single call site receives every mapper: the keyed lookup is megamorphic and V8 cannot inline the mapper.

## Goals / Non-Goals

**Goals:**

- One call site per property in the generated code, with a constant id, so that V8 can inline the type mapper.
- The same values, errors, options and reads as `execMapper()`, including a mapper replaced, removed or written in the table between two calls, and a table replaced by a subclass.

**Non-Goals:**

- Inlining the built-in conversions (`inline-builtin-json-mappers`, the next step).
- The date option objects (`{...options, options: {format}}`): unchanged at this step.
- The calls to compiled model mappers and to discriminators, and the per-item calls of the runtime collection mappers: they keep `execMapper()`.
- `syncTypeMappers()` on every call (tracked in tsedio/tsed#3579).

## Decisions

### Read the current table at the call site

The generated code reads `compiler.mappers["<id>"]` on each call: `compiler` is the compiler itself, injected in the globals. This is the lookup `execMapper()` does, with a constant key and a call site per property. Every change of the table is seen at the next call, as today:

- a mapper registered again by `syncTypeMappers()`;
- a mapper added or removed by `addTypeMapper()` / `removeTypeMapper()`;
- a mapper written directly by a subclass;
- the whole table replaced.

A removed mapper throws a `TypeError`, as in `execMapper()`.

Rejected: a second table of the registered functions (`typeMapperFns`), with a guard `mappers[id] === typeMapperFns[id]`. It brings no measurable gain over this version (see the measures in the pull request), and it needs extra code to follow a removed mapper and a replaced table.

### Which ids are called from the generated code

`addTypeMapper()` adds the id to `typeMapperIds`. When the compiler writes a call:

- an id in `typeMapperIds` gets the generated call;
- any other id gets `execMapper()`.

A type mapper added after a model was compiled is reached through `execMapper()` by that model, which stays correct. An id removed by `removeTypeMapper()` stays in the set: the generated call then fails as `execMapper()` does.

The generated call is written at three kinds of call site:

- the property fillers;
- the collections (`Array`, `Set`, `Map`, with the item mapper id in the options);
- the additional properties of the deserializer.

The discriminator switch calls model mappers only, so it is unchanged.

### `isObjectID()` first, on objects only

`isObjectID(v)` is `!!(v && v._bsontype)`. A primitive has no own `_bsontype`, so the generated code and `execMapper()` call `isObjectID()` only when `typeof v` is `"object"` or `"function"`. A polluted `String.prototype._bsontype` is not supported. As in `execMapper()`, the ObjectID check comes first, its marker is read once, and the table is read after it.

### Values read once

The generated code reads a variable: the property variable (`__key`), or `value`, which holds `input[key]` for the additional properties of the deserializer. An accessor is read once, as with `execMapper()`.

### Options

The generated call passes the same options expression as `execMapper()`, so a custom mapper reads the same context.

## Risks / Trade-offs

- [The generated source is longer] → no snapshot holds it, and it is only read when debugging a mapper.
- [A spy on `execMapper` sees fewer calls] → this is not a public contract.
- [`compiler.mappers` is a large dictionary-mode object] → the keyed load with a constant key is the lookup `execMapper()` already did, and the measures show that the gain is kept.

## Results

See the pull request:

- micro-benchmark of `serialize()` / `deserialize()`: 500 orders, one order, the `POST /orders` body, a custom mapper;
- HTTP A/B on Express, Koa and Fastify, against `production` and against the version with a second table.
