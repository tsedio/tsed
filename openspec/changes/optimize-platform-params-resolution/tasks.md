## 1. Baseline

- [x] 1.1 Micro-benchmark `PlatformParams.compileHandler()` (users path + query, body model, no parameter) and profile the users scenario
- [x] 1.2 Check each lead of the first profile (Promise.all, awaited pipes, json-mapper options, AJV recompilation)
- [ ] 1.3 HTTP benchmark of `GET /users/:id` on Fastify and Express, v8.50.2 against the branch

## 2. Non-regression tests (written first, run against the old code too)

- [ ] 2.1 `PlatformParams.getArg()`: synchronous pipes, async pipe then sync pipe, thenable, sync throw, rejection
- [ ] 2.2 `PlatformParams.compileHandler()`: synchronous instance, async instance, rejected instance and argument, argument error
- [ ] 2.3 `ValidationPipe`: same schema object, new options object per call, mutated options
- [ ] 2.4 `JsonDeserializer`: conversion method removed, added, mapper replaced between two calls

## 3. Optimizations (one commit each)

- [ ] 3.1 `perf(platform-params)`: `getArg()` awaits only promises, `compileHandler()` uses `Promise.all()` only for a promised instance
- [ ] 3.2 `perf(platform-params)`: `ValidationPipe` builds its validation options once per parameter
- [ ] 3.3 `perf(json-mapper)`: the deserializer checks the conversion method when mapping, not on every `map()`

## 4. Verification

- [ ] 4.1 Suites: `platform-params`, `json-mapper`, `ajv`, `platform-express`, `platform-koa`, `platform-fastify`, `platform-http`
- [ ] 4.2 `pnpm test:lint` and type check of the changed packages
- [ ] 4.3 A/B HTTP benchmark (Fastify, Express) with confidence intervals, in the PR description
