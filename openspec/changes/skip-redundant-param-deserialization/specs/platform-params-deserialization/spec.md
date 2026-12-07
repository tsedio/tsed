## ADDED Requirements

### Requirement: A primitive value already of its type is not deserialized again

`DeserializerPipe` SHALL return the value unchanged, without calling `deserialize()`, only when the parameter has no collection type, its type is `Number`, `String` or `Boolean`, the value already has that primitive type (and is not `NaN`), and the built-in `PrimitiveMapper` with its original methods is registered for that type. Otherwise it SHALL call `deserialize()` as before.

#### Scenario: Number already cast

- **WHEN** a `number` parameter receives the number `42` from the previous pipe
- **THEN** the pipe returns `42` and `deserialize()` is not called

#### Scenario: Raw string for a number parameter

- **WHEN** a `number` parameter receives the string `"42"`
- **THEN** the pipe returns the number `42` through `deserialize()`

#### Scenario: NaN

- **WHEN** a `number` parameter receives `NaN`
- **THEN** the pipe calls `deserialize()`, which throws a `CastError` as before

#### Scenario: String and boolean already of their type

- **WHEN** a `string` parameter receives `"abc"` or a `boolean` parameter receives `true`
- **THEN** the pipe returns the value unchanged

#### Scenario: Collection or model parameter

- **WHEN** the parameter is an array of numbers or a class
- **THEN** the pipe calls `deserialize()` as before

#### Scenario: Mapper replaced for the type

- **WHEN** another mapper is registered for `Number`, or the `Number` method of the registered `PrimitiveMapper` or of `PrimitiveMapper.prototype` is replaced
- **THEN** the pipe calls `deserialize()`, so the replaced mapper or method is used
