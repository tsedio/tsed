## 1. Tests (run against the old code too)

- [ ] 1.1 `DeserializerPipe`: number already cast, raw string, NaN, string and boolean, collection and model, replaced mapper and replaced method

## 2. Implementation

- [ ] 2.1 `perf(platform-params)`: `DeserializerPipe` skips `deserialize()` for a primitive value already of its type, guarded by identity

## 3. Verification

- [ ] 3.1 Micro-benchmark of the users handler
- [ ] 3.2 Suites: `platform-params`, `json-mapper`, `ajv`, `platform-http`, `platform-express`, `platform-koa`, `platform-fastify`, `platform-fulmine`; `pnpm test:lint`; type check
- [ ] 3.3 HTTP A/B benchmark of `GET /users/:id` on the 4 platforms, against tsedio/tsed#3578
