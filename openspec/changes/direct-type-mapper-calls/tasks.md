## 1. Compiler

- [x] 1.1 `JsonMapperCompiler`: `typeMapperIds` filled by `addTypeMapper()`, `compiler` and `isObjectID` globals
- [x] 1.2 `JsonMapperCompiler.mapperCall()`: ObjectID check then `compiler.mappers[id]` call for a type mapper id, `execMapper()` otherwise
- [x] 1.3 `execMapper()`: `isObjectID()` only for an object or a function

## 2. Generated code

- [x] 2.1 `JsonSerializer`: property and collection calls through `mapperCall()`
- [x] 2.2 `JsonDeserializer`: property, collection and additional properties calls through `mapperCall()`
- [x] 2.3 Update the snapshots of the generated mappers (none in the repository: no snapshot holds the generated source)

## 3. Tests

- [x] 3.1 Non-regression tests for every scenario (serializer and deserializer), passing on the old code too
- [x] 3.2 `json-mapper`, `schema`, `platform-params`, `platform-response-filter` suites, `pnpm test:lint`, type check

## 4. Measures

- [x] 4.1 Micro-benchmark `serialize()` / `deserialize()`: 500 orders, one order, the `POST /orders` body, a custom mapper; against the version with a second table (`typeMapperFns`) and a guard
- [x] 4.2 HTTP A/B of `GET /users/:id`, `POST /orders`, `GET /orders?size=500` on Express, Koa and Fastify
