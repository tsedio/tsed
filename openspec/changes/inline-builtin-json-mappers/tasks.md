Depends on `direct-type-mapper-calls` (tsedio/tsed#3593): start from its branch, or from `production` once it is merged.

## 1. Tests (run against the old code too)

- [x] 1.1 Serializer and deserializer: string, number (`-0`), boolean of their type; values of another type; `NaN` (`CastError`); `null`
- [x] 1.2 Custom `Number` mapper registered before and after a first mapping; subclasses of `PrimitiveMapper`; conversion method replaced after and during a mapping
- [x] 1.3 Mapper table written, replaced, or `String` removed during a mapping
- [x] 1.4 Dates: `@DateTime()`, subclass overriding `toISOString()`, invalid date (`RangeError`), string, number and `null` values, date marked as an ObjectID, custom mapper with the `format` option, `serialize()` replaced after and during a mapping
- [x] 1.5 Additional properties typed `Number` in the deserializer

## 2. Implementation

- [x] 2.1 `perf(json-mapper)`: `inlineTypeMapper()` and the `inline` flag of `TypeMapperEntry`, state kept by `syncTypeMappers()`
- [x] 2.2 `perf(json-mapper)`: guarded inline conversion in `mapperCall()`, `String`, `Number`, `Boolean` in both mappers, `Date` in the serializer
- [x] 2.3 `execMapper()` checks `isObjectID()` for objects and functions only: done by `direct-type-mapper-calls` (tsedio/tsed#3593)

## 3. Verification

- [x] 3.1 Micro-benchmark (500 orders, 1 order, body deserialization), alternated with `production` and `direct-type-mapper-calls`
- [x] 3.2 Suites: `json-mapper`, `schema`, `platform-params`, `platform-response-filter`, `platform-http`, `platform-express`, `platform-koa`, `platform-fastify`; `pnpm test:lint`; type check. `mongoose` needs Docker
- [x] 3.3 HTTP A/B benchmark of `POST /orders` and `GET /orders?size=500` on Express, Koa and Fastify
