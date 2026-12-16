## 1. Implementation

- [x] 1.1 Add `modernProtocol` and route 2026-07-28 requests to `createMcpHandler` when it is enabled
- [x] 1.2 Apply `transportOptions` to that path
- [x] 1.3 Close running handlers on `$onDestroy`

## 2. Tests and documentation

- [x] 2.1 Unit tests; integration tests with the SDK client on Express and Fastify
- [x] 2.2 Document the behavior in `docs/docs/mcp.md` and in the `tsed-mcp-server` agent skill

## 3. Validation

- [x] 3.1 `pnpm test` and `pnpm test:types` in `packages/platform/platform-mcp`, `pnpm test:lint`
- [x] 3.2 `openspec validate add-platform-mcp-protocol-2026`
