## 1. Baseline

- [x] 1.1 Micro-benchmark `PlatformParams.compileHandler()` (users path + query, body model, no parameter) and profile the users scenario
- [x] 1.2 Check each lead of the first profile (Promise.all, awaited pipes, json-mapper options, AJV recompilation)
- [x] 1.3 HTTP benchmark of `GET /users/:id` on Fastify and Express, v8.50.2 against the branch

## 2. Non-regression tests (written first, run against the old code too)

- [x] 2.1 `PlatformParams.getArg()`: synchronous pipes, async pipe then sync pipe, thenable, sync throw, rejection
- [x] 2.2 `PlatformParams.compileHandler()`: synchronous instance, async instance, rejected instance and argument, argument error
- [x] 2.3 `ValidationPipe`: same schema object, new options object per call, mutated options
- [x] 2.4 `JsonDeserializer`: conversion method removed, added, mapper replaced between two calls

## 3. Optimizations (one commit each)

- [x] 3.1 `perf(platform-params)`: `getArg()` awaits only promises, `compileHandler()` uses `Promise.all()` only for a promised instance
- [x] 3.2 `perf(platform-params)`: `ValidationPipe` builds its validation options once per parameter
- [x] 3.3 `perf(json-mapper)`: the deserializer checks the conversion method when mapping, not on every `map()`

## 4. Verification

- [x] 4.1 Suites: `platform-params`, `json-mapper`, `ajv`, `platform-http`, `platform-express`, `platform-koa`, `platform-fastify`, `platform-fulmine`
- [x] 4.2 `pnpm test:lint` and type check of the changed packages
- [x] 4.3 A/B HTTP benchmark (Fastify, Koa, Express, fulmine.js) with confidence intervals, in `design.md` > Results (to copy in the PR description)
