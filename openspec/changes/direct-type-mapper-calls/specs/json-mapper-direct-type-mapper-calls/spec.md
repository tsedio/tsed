## ADDED Requirements

### Requirement: Type mappers are called directly from the generated mappers

The mappers that `JsonSerializer` and `JsonDeserializer` generate SHALL call a registered type mapper directly, without `execMapper()`, when two conditions hold: the function registered for the id in the mapper table is the one `addTypeMapper()` registered, and the value is not an ObjectID. The direct call SHALL pass the same value and options as `execMapper()`. In every other case, the generated mappers SHALL call `execMapper()` with the same arguments as before.

#### Scenario: Built-in type mappers

- **WHEN** a model with `String`, `Number`, `Boolean`, `Date`, `any`, array, `Set` and `Map` properties is serialized or deserialized
- **THEN** the result is the same as before
- **AND** `execMapper()` is not called for these properties

#### Scenario: NaN

- **WHEN** a `Number` property holds `NaN` during deserialization
- **THEN** the mapping throws the same `CastError` as before

#### Scenario: Custom mapper for a primitive type

- **WHEN** a class decorated with `@JsonMapper(String)` replaces the built-in mapper, before or after a first mapping of the model
- **THEN** the next mapping calls the custom mapper for every `String` property, with the same options as before

#### Scenario: Subclass of the built-in mapper

- **WHEN** a subclass of `PrimitiveMapper` is registered for `String`
- **THEN** the next mapping calls the subclass, as before

#### Scenario: Method replaced or removed on the mapper instance

- **WHEN** the `serialize`, `deserialize` or conversion method of a registered mapper instance is replaced, or removed so that the prototype method applies again, between two mappings
- **THEN** the next mapping calls the current method, as before

#### Scenario: Types passed to the call

- **WHEN** `serialize()` or `deserialize()` receives a `types` map holding another mapper for `String`
- **THEN** that mapper is called for the `String` properties, as before

#### Scenario: Type mapper added or removed on the compiler

- **WHEN** `addTypeMapper()` registers another function for an id, or `removeTypeMapper()` removes it, after a model using that id was compiled
- **THEN** the next mapping calls the new function, or fails as before when nothing is registered for the id

#### Scenario: Two models with the same name

- **WHEN** a type mapper is registered for `Date` and another for the string `"Date"`
- **THEN** the mapping uses the last registered one, as before

#### Scenario: Mapper table written directly

- **WHEN** a subclass writes another function in `this.mappers` for a type mapper id
- **THEN** the generated mappers call that function through `execMapper()`

#### Scenario: Mapper table replaced

- **WHEN** a subclass replaces `this.mappers` with another table, before or after a first mapping
- **THEN** the next mapping uses the functions of the new table

#### Scenario: Value read once

- **WHEN** an additional property typed by `@AdditionalProperties()` is an accessor, or a value has a `_bsontype` accessor
- **THEN** the accessor is read once, as before

#### Scenario: ObjectID value

- **WHEN** a property mapped by a type mapper holds an ObjectID
- **THEN** the value is mapped to its string, as before

### Requirement: `execMapper()` checks ObjectIDs on objects only

`execMapper()` SHALL call `isObjectID()` only when the value is an object or a function, and SHALL return the same result as before for every value.

#### Scenario: Primitive value

- **WHEN** `execMapper()` maps a string, a number, a boolean, `null` or `undefined`
- **THEN** it calls the registered mapper with the value, without calling `isObjectID()`
