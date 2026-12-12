## Context

`JsonMapperCompiler` generates one arrow function per model and groups (`createMapper()`), compiled with `new Function()` and the `globals`. Since `direct-type-mapper-calls` (tsedio/tsed#3593), a property whose type has a type mapper is written by `JsonMapperCompiler.mapperCall()` as an `isObjectID()` check on objects, then `compiler.mappers["<id>"](value, options)`: the current mapper table is read at each call. This change adds the inline conversion in front of that expression (written `<call>` below).

`syncTypeMappers()` runs at the start of every `map()` call. It registers again the type mapper of a model when the mapper was replaced, when its `serialize` or conversion method changed (serializer), or when its entry was replaced or removed from the table. For an unchanged `PrimitiveMapper` or `DateMapper`, the serializer registers a fast function (`createTypeMapper()`): `(value) => typeof value !== "object" ? conversion.call(mapper, value) : value`, with the conversion read at registration, and `(value) => mapper.serialize(value)`, which reads `serialize` on each call. The deserializer registers, for any mapper, a function that reads the conversion method on each call and calls `deserialize()` when there is none.

## Goals / Non-Goals

**Goals:**

- Remove the type mapper call and the option objects for a primitive or a date mapped by an unchanged built-in mapper.
- Keep the values, the errors and the calls to custom or modified mappers identical, including a mapper replaced between two `map()` calls.

**Non-Goals:**

- The `{...options, self: input}` copy per object: `self` is public (`JsonHookContext.self`, mongoose `dynamicRef`).
- `syncTypeMappers()` itself, still run on every call (tracked in tsedio/tsed#3579).
- Inlining a date in the deserializer: `new Date(value)` is the work itself.

## Decisions

### Guard by identity, checked on each value

For each type it can inline, the compiler keeps a state object `{fn, mapper, builtin}`, injected once in the globals as `inline<Id>`. When `syncTypeMappers()` registers a type mapper, it sets `fn` to the registered function if its entry is flagged `inline`, `null` otherwise, and `mapper` to the mapper. `builtin` is the built-in method the inline conversion depends on.

- Serializer: an entry is flagged when `createTypeMapper()` built a fast function (exact class, original `serialize` and conversion methods).
- Deserializer: every entry is flagged. The registered function calls the conversion method of the mapper whenever it is a function, so the per-value method check is enough, for a subclass of `PrimitiveMapper` too.

The generated code reads, for a `String` property:

```js
__name = typeof __name === "string" && compiler.mappers["String"] === inlineString.fn && inlineString.mapper.String === inlineString.builtin ? __name : <call>;
```

and for a date in the serializer:

```js
__createdAt =
  __createdAt instanceof Date && !__createdAt._bsontype && compiler.mappers["Date"] === inlineDate.fn && inlineDate.mapper.serialize === inlineDate.builtin
    ? inlineDate.mapper.serialize(__createdAt)
    : <call with {...options, options: {format: "date-time"}}>;
```

The inline branch returns what the registered function would return:

- `compiler.mappers[id]` is read for each value, as `<call>` does, so a direct write, a replaced table or a removed mapper, even during a mapping, makes the guard fail.
- The method is read for each value, so a conversion method or a `serialize()` replaced during a mapping is called as the registered function would call it. For the serializer primitives, whose function holds the conversion read at registration, the check fails and the function returns the same value as before.
- `NaN` fails `v === v` and reaches the mapper and its `CastError`. A date marked as an ObjectID (`_bsontype`) reaches the ObjectID check of `<call>`.

Rejected:

- A version flag set at registration only: it misses a direct write to `mappers` and a method replaced in place.
- Recomputing the eligibility once per `map()` call, without the per-value method check: a conversion method removed during a mapping must make the next values fall back to `deserialize()` in the deserializer (documented in `createTypeMapperEntry()`).
- Exporting the private `toISO()` of `DateMapper`: calling `mapper.serialize()` once the guard proved it is the built-in one keeps the public API unchanged; V8 inlines this monomorphic call.

## Risks / Trade-offs

- [Generated source changes] → the snapshot tests of the generated mappers change. Reviewers read the new snapshots.
- [A spy on a type mapper sees fewer calls] → no public contract; noted in the changelog.
- [Five property reads per value] → the table lookup stays, the call, the ObjectID check and the date options go (measured below).

## Results

To fill once implemented: micro-benchmark (`zz-perf.spec.ts`) and HTTP A/B on the 4 platforms (`GET /users/:id`, `POST /orders`, `GET /orders?size=500`).
