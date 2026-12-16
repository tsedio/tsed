import type {Implementation, McpServer, ServerOptions} from "@modelcontextprotocol/server";
import type {StreamableHTTPServerTransportOptions} from "@modelcontextprotocol/node";
import type {TokenProvider} from "@tsed/di";
import type {PlatformMcpAuthSettings} from "./PlatformMcpAuthSettings.js";
import type {PlatformMcpPreAuthSettings} from "./PlatformMcpPreAuth.js";
import type {PlatformMcpUpstreamSettings} from "./PlatformMcpUpstreamSettings.js";

/**
 * Configuration fragment accepted under `configuration.mcp` to wire the Platform MCP module.
 *
 * @module platform/mcp
 * @since 8.17.0
 */
export interface PlatformMcpSettings {
  /**
   * Mount path for the MCP endpoint. Defaults to `/mcp`.
   */
  path?: string;
  /**
   * Whether the HTTP endpoint should be enabled. Defaults to `true`.
   */
  enabled?: boolean;
  /**
   * Optional name reported to MCP clients. Falls back to the Ts.ED app name.
   */
  name?: string;
  /**
   * Optional version reported to MCP clients. Falls back to the Ts.ED app version.
   */
  version?: string;
  /**
   * Optional human-readable server title exposed to MCP clients.
   */
  title?: Implementation["title"];
  /**
   * Optional server description exposed to MCP clients.
   */
  description?: Implementation["description"];
  /**
   * Optional canonical website URL exposed to MCP clients.
   */
  websiteUrl?: Implementation["websiteUrl"];
  /**
   * Optional icon descriptors exposed to MCP clients.
   */
  icons?: Implementation["icons"];
  /**
   * Optional tokens registered through configuration.
   */
  tools?: TokenProvider[];
  resources?: TokenProvider[];
  prompts?: TokenProvider[];
  /**
   * Optional low-level MCP server options forwarded to `new McpServer(serverInfo, options)`.
   */
  serverOptions?: ServerOptions;
  /**
   * Called with every new `McpServer`, after the configured tools, resources and prompts are registered and before the
   * server is connected to a transport. Use it for what needs the server instance, such as attaching an SDK extension.
   *
   * The HTTP endpoint creates a server per request, so the callback runs on every request. It must be synchronous.
   */
  configureServer?: (server: McpServer) => void;
  /**
   * Optional transport options for the MCP server.
   */
  transportOptions?: StreamableHTTPServerTransportOptions;
  /**
   * Also serve MCP 2026-07-28 and later on the HTTP endpoint: a request whose `Mcp-Protocol-Version` header names
   * such a revision is answered by the SDK `createMcpHandler` instead of the transport. Defaults to `false`.
   *
   * Only `enableJsonResponse: false`, `keepAliveMs` and `maxRequestBodySize` of `transportOptions` apply to these
   * requests. The SDK enforces `maxRequestBodySize` on a body it reads itself, not on one the platform has already
   * parsed: the limit of the platform body parser bounds that one. One SDK handler serves all these requests of an
   * endpoint, so its limit of open `subscriptions/listen` streams is shared by the callers.
   *
   * The DNS rebinding protection options do not apply to these requests, so the application refuses to start when
   * `enableDnsRebindingProtection` is set together with `modernProtocol`. Validate the `Host` and `Origin` headers in
   * front of the endpoint instead, e.g. with `hostHeaderValidation` and `originValidation` of
   * `@modelcontextprotocol/node`.
   */
  modernProtocol?: boolean;
  /**
   * Third-party MCP server exposed through this endpoint (gateway mode).
   */
  upstream?: PlatformMcpUpstreamSettings;
  /**
   * Protect the HTTP endpoint: with an OAuth authorization server (`issuer`, `resource`, ...), with a custom
   * check (`preAuth`), or with both.
   */
  auth?: PlatformMcpAuthSettings | PlatformMcpPreAuthSettings;
  /**
   * Let MCP clients running in a browser (e.g. the MCP Inspector) call the endpoint: answers the CORS preflight
   * and adds the CORS headers to every response of the endpoint, 401 challenges included, exposing the
   * `WWW-Authenticate`, `Mcp-Session-Id` and `Mcp-Protocol-Version` headers.
   *
   * `true` allows any origin. Disabled by default, so an application keeps its own CORS middleware.
   */
  cors?: boolean | PlatformMcpCorsSettings;
}

/**
 * CORS options of an MCP endpoint.
 *
 * @module platform/mcp
 */
export interface PlatformMcpCorsSettings {
  /**
   * Origins allowed to call the endpoint: `"*"` (default) or a list of origins, echoed back when the request
   * comes from one of them.
   */
  origin?: "*" | string[];
  /**
   * Seconds a browser may cache the preflight response. Defaults to `600`.
   */
  maxAge?: number;
}

declare global {
  namespace TsED {
    interface Configuration {
      mcp?: PlatformMcpSettings | PlatformMcpSettings[];
    }
  }
}
