import type {IncomingHttpHeaders} from "node:http";

/**
 * First protocol revision without `initialize`: every request carries the version and describes its own client.
 */
const FIRST_MODERN_PROTOCOL_VERSION = "2026-07-28";

/**
 * Tells whether a request speaks MCP 2026-07-28 or later, from its `Mcp-Protocol-Version` header.
 *
 * The header is mandatory from that revision on, so the body does not have to be read to route the request.
 *
 * @param headers Headers of the request.
 * @module platform/mcp
 */
export function isModernProtocolRequest(headers: IncomingHttpHeaders) {
  const version = headers["mcp-protocol-version"];

  return typeof version === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version) && version >= FIRST_MODERN_PROTOCOL_VERSION;
}
