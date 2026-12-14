## Why

The Ts.ED MCP endpoint connects each request to a `NodeStreamableHTTPServerTransport`, which only speaks the 2025 protocol revisions. A client of MCP 2026-07-28 falls back to 2025, and features it only uses on the new revision (extensions such as Skills, `server/discover`, `subscriptions/listen`) are not reachable.

## What Changes

- Add the `modernProtocol` setting, `false` by default. When enabled, serve requests carrying `Mcp-Protocol-Version: 2026-07-28` (or later) with the SDK `createMcpHandler`, on the same path, with the same server, authentication and upstream attachment.
- Keep the current transport for every other request, and for all requests without the setting.
- Close the running handlers of the new path when the application stops.
- The deprecated DNS rebinding options of `transportOptions` do not apply to the new path; this is documented and is one reason for the opt-in.

No breaking change: nothing changes unless the setting is enabled. The CLI `stdio` and Streamable HTTP servers are not part of this change.

## Capabilities

### New Capabilities

<!-- none -->

### Modified Capabilities

- `mcp-endpoint`: the HTTP endpoint serves MCP 2026-07-28 next to the 2025 revisions.

## Impact

- `packages/platform/platform-mcp`: `PlatformMcpSettings`, `PlatformMcpModule` and one HTTP utility.
- `docs/docs/mcp.md` and the `tsed-mcp-server` agent skill.
