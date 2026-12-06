## Why

Follow-up of tsedio/tsed#3578 (lead 2 of tsedio/tsed#3579). For a primitive parameter (`@PathParams("id") @Integer() id: number`), `ValidationPipe` casts the raw value with `deserialize(value, {type})`, then `DeserializerPipe` calls `deserialize()` again on the cast value. The second call returns the same value, but it pays the option mapping and the check of the 14 registered type mappers. An upper bound that skips it takes the `GET /users/:id` handler from 3.47 to 2.06 µs per call (-41%).

## What Changes

- `DeserializerPipe.transform()` returns the value as is, without calling `deserialize()`, when that call would return it unchanged: a parameter of type `Number`, `String` or `Boolean`, no collection type, a value that already has that primitive type (not `NaN`), and the built-in `PrimitiveMapper` registered for the type with its original methods.
- In every other case (a raw string, `NaN`, a collection, a model, a mapper replaced with `@JsonMapper(Number)` or a changed method), `deserialize()` is called as before.

No public API changes, at runtime or in typings.

## Capabilities

### New Capabilities

- `platform-params-deserialization`: a primitive parameter value that is already of its type is not deserialized a second time.

### Modified Capabilities

<!-- None. -->

## Impact

- Code: `packages/platform/platform-params/src/pipes/DeserializerPipe.ts` and its spec.
- Behaviour: none for the values and errors. `deserialize()` is no longer called for such a value, which a test spying on it could notice.
