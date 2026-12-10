## Why

First step of tsedio/tsed#3589. For every property mapped by a type mapper (`String`, `Number`, `Boolean`, `Date`, `Object`, the collections, a custom `@JsonMapper()` class), the code that `@tsed/json-mapper` generates for a model calls `execMapper('<id>', value, options)`. `execMapper()` checks `isObjectID(value)`, then looks the mapper up by name in `this.mappers` and calls it. This single call site receives every type mapper and every value of every model. The lookup is megamorphic, and V8 cannot inline the mapper where it is used.

This step moves that work to the generated code, for every type mapper, built-in or custom. Each property gets its own call site, with a constant id, and V8 can inline the mapper there. The inlining of the built-in conversions (`inline-builtin-json-mappers`) comes next, on top of this step.

## What Changes

- `JsonMapperCompiler` records the ids registered by `addTypeMapper()` (`typeMapperIds`), and injects itself (`compiler`) and `isObjectID` in the globals of the generated code.
- When the compiler writes the call for a property, a collection or an additional property, and its mapper id is a type mapper at that moment, the generated code does what `execMapper()` does, at this call site:

  ```js
  __v =
    (typeof __v === "object" || typeof __v === "function") && isObjectID(__v) ? __v.toString() : compiler.mappers["String"](__v, options);
  ```

  The mapper is read from the current `this.mappers` table on each call, as in `execMapper()`. Any other id (a compiled model, a discriminator) still calls `execMapper()`.

- `execMapper()` calls `isObjectID()` only for an object or a function.
- The deserializer reads a typed additional property once (`const value = input[key]`) before mapping it.

No public API changes, at runtime or in typings. Nothing else changes either: the options passed to a mapper, the serialized and deserialized values, the errors, and the calls to a custom, modified, removed or replaced mapper.

## Capabilities

### New Capabilities

- `json-mapper-direct-type-mapper-calls`: the generated mappers call the type mappers from their own call sites, with the same result as `execMapper()`.

### Modified Capabilities

<!-- None. -->

## Impact

- Code: `packages/specs/json-mapper/src/domain/JsonMapperCompiler.ts`, `JsonSerializer.ts`, `JsonDeserializer.ts`, and their specs. No snapshot holds the generated source.
- Behaviour: none. A test that spies on `execMapper` sees fewer calls.
- Dependent suites: `json-mapper`, `schema`, `platform-params`, `platform-response-filter`, `mongoose` (ObjectId).
