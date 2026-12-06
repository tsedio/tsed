## ADDED Requirements

### Requirement: Parameter pipes are awaited only when they return a promise

`PlatformParams.getArg()` SHALL run the pipes of a parameter in priority order, pass each pipe the resolved value of the previous one, and await a pipe result only when it is a promise or a thenable. It SHALL keep returning a promise.

#### Scenario: Synchronous pipes

- **WHEN** every pipe of a parameter returns a plain value
- **THEN** `getArg()` returns a promise resolved with the value of the last pipe
- **AND** each pipe receives the value returned by the previous one

#### Scenario: Asynchronous pipe between synchronous pipes

- **WHEN** a pipe returns a promise and the next pipe is synchronous
- **THEN** the next pipe receives the resolved value, not the promise

#### Scenario: Thenable returned by a pipe

- **WHEN** a pipe returns an object with a `then()` method that is not a `Promise`
- **THEN** the next pipe receives the value the thenable resolves with

#### Scenario: Pipe that throws synchronously

- **WHEN** a pipe throws synchronously
- **THEN** `getArg()` returns a rejected promise with a `ParamValidationError` built from the parameter and the error
- **AND** the next pipes are not called

#### Scenario: Pipe that rejects

- **WHEN** a pipe returns a rejected promise
- **THEN** `getArg()` rejects with a `ParamValidationError` built from the parameter and the rejection reason

### Requirement: The compiled handler waits for a promised instance and its arguments together

The handler returned by `PlatformParams.compileHandler()` for a method with parameters SHALL return a promise, and SHALL wait for the controller instance with `Promise.all()` only when the injector returns a promise.

#### Scenario: Synchronous instance

- **WHEN** the controller instance is built synchronously
- **THEN** the handler resolves with the value returned by the method, called with the resolved arguments then the context

#### Scenario: Instance built asynchronously

- **WHEN** the injector returns a promise of the controller instance
- **THEN** the method is called on the resolved instance with the resolved arguments then the context

#### Scenario: Rejected instance and rejected argument

- **WHEN** the injector returns a rejected promise and an argument rejects too
- **THEN** the handler rejects with whichever of the two rejects first, as `Promise.all()` does, and no rejection is left unhandled

#### Scenario: Argument error

- **WHEN** a parameter fails its validation
- **THEN** the handler rejects with the `ParamValidationError` and the method is not called

### Requirement: Validation options are built once per parameter

`ValidationPipe` SHALL pass the validator the same `schema`, `type` and `collectionType` as `compile(metadata, {customKeys: true})`, `metadata.isClass ? metadata.type : undefined` and `metadata.collectionType` give, and SHALL give it a new options object on each call.

#### Scenario: Same parameter validated twice

- **WHEN** the same parameter is validated twice
- **THEN** the validator receives two distinct options objects holding the same schema object

#### Scenario: Validator that mutates its options

- **WHEN** a validator changes a property of the options it received
- **THEN** the next validation of the same parameter receives the original options

### Requirement: The deserializer follows conversion methods without probing every mapper

`JsonDeserializer` SHALL call the method named after the type when the registered type mapper has one at mapping time, and the mapper `deserialize()` method with the type otherwise, without rebuilding the type mapper registration when that method is added or removed.

#### Scenario: Conversion method removed between two calls

- **WHEN** the conversion method of a registered mapper (for example `String` of the primitive mapper) is set to `undefined` after a first `deserialize()`
- **THEN** the next `deserialize()` of that type calls the mapper `deserialize()` method with the type

#### Scenario: Conversion method added between two calls

- **WHEN** a registered mapper without conversion method gains one after a first `deserialize()`
- **THEN** the next `deserialize()` of that type calls the new method

#### Scenario: Mapper replaced in the types container

- **WHEN** another mapper is registered for a type after a first `deserialize()`
- **THEN** the next `deserialize()` of that type uses the new mapper
