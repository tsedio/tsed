## Why

First step of tsedio/tsed#3589. For every property mapped by a type mapper (`String`, `Number`, `Boolean`, `Date`, `Object`, the collections, a custom `@JsonMapper()` class), the code that `@tsed/json-mapper` generates for a model calls `execMapper('<id>', value, options)`. `execMapper()` checks `isObjectID(value)`, then looks the mapper up by name in `this.mappers` and calls it. This single call site receives every type mapper and every value of every model. The lookup is megamorphic, and V8 cannot inline the mapper where it is used.

This step makes the generated code call the registered function directly, behind a guard by identity, for every type mapper, built-in or custom. Each call site then sees one function, which V8 can inline. The inlining of the built-in conversions (`inline-builtin-json-mappers`) comes next, on top of this step.

## What Changes

- `JsonMapperCompiler` keeps one slot per type mapper, `typeMapperFns[id]`. It is injected once in the globals of the generated code, with `mappers` (the `this.mappers` table), `isObjectID` and `execTypeMapper` (a call through the current table, without the ObjectID check). `addTypeMapper()` sets the slot. `removeTypeMapper()` sets it to a function that is never registered, so the guard fails.
- When the compiler writes the call for a property, a collection or an additional property, and its mapper id is a type mapper at that moment, the generated code reads:

  ```js
  __v =
    (typeof __v === "object" || typeof __v === "function") && isObjectID(__v)
      ? __v.toString()
      : mappers["String"] === typeMapperFns["String"]
        ? typeMapperFns["String"](__v, options)
        : execTypeMapper("String", __v, options);
  ```

  It does what `execMapper()` does, reading the value and its ObjectID marker once. Any other id (a compiled model, a discriminator) still calls `execMapper()`.

- `syncTypeMappers()` detects a mapper table replaced by a subclass: it clears the slots the compiled mappers hold, so they read the current table, and injects the new table for the next compiled mappers.

- `execMapper()` calls `isObjectID()` only for an object or a function.

No public API changes, at runtime or in typings. Nothing else changes either: the options passed to a mapper, the serialized and deserialized values, the errors, and the calls to a custom or modified mapper.

## Capabilities

### New Capabilities

- `json-mapper-direct-type-mapper-calls`: the generated mappers call the registered type mapper directly, with the same result as `execMapper()`.

### Modified Capabilities

<!-- None. -->

## Impact

- Code: `packages/specs/json-mapper/src/domain/JsonMapperCompiler.ts`, `JsonSerializer.ts`, `JsonDeserializer.ts`, and their specs. The generated source changes, so the snapshots of the generated mappers are updated.
- Behaviour: none. A test that spies on `execMapper` sees fewer calls.
- Dependent suites: `json-mapper`, `schema`, `platform-params`, `platform-response-filter`, `mongoose` (ObjectId).
