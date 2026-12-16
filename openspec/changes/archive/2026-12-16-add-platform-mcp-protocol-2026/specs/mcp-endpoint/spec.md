## ADDED Requirements

### Requirement: Protocol revisions of the HTTP endpoint

Every mounted MCP path SHALL serve the 2025 revisions, and MCP 2026-07-28 as well when `modernProtocol` is enabled. Then a request whose `Mcp-Protocol-Version` header names 2026-07-28 or later SHALL be served without session nor `initialize` handshake. Any other request SHALL be served as before, with all of `transportOptions`. Authentication, the declarations of the endpoint and its upstream SHALL apply to both.

#### Scenario: Client of the 2026-07-28 revision

- **WHEN** a client negotiating the newest revision connects to an endpoint with `modernProtocol`
- **THEN** it discovers the server with `server/discover`, negotiates `2026-07-28` and calls its tools

#### Scenario: Client of a 2025 revision

- **WHEN** a client connects with `initialize`
- **THEN** it negotiates a 2025 revision and receives the same responses as before

#### Scenario: Protected endpoint

- **WHEN** a 2026-07-28 request reaches a protected endpoint without a valid token
- **THEN** the response is `401`, and with a valid token the handlers receive `ctx.http.authInfo`

#### Scenario: Setting not enabled

- **WHEN** a client negotiating the newest revision connects to an endpoint without `modernProtocol`
- **THEN** it negotiates a 2025 revision

#### Scenario: DNS rebinding protection with the setting

- **WHEN** `enableDnsRebindingProtection` is set on an endpoint with `modernProtocol`
- **THEN** the application refuses to start

#### Scenario: Application stops with an open subscription

- **WHEN** the application is destroyed while a `subscriptions/listen` stream is open
- **THEN** the stream is closed
