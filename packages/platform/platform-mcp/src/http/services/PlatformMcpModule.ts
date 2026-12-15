import {application, type OnRoutesInit, type PlatformContext, type PlatformRouteDetails} from "@tsed/platform-http";
import {constant, inject, injectable, logger} from "@tsed/di";
import type {PlatformMcpAuthSettings, PlatformMcpSettings} from "../../common/index.js";
import {NodeStreamableHTTPServerTransport, toNodeHandler} from "@modelcontextprotocol/node";
import {type AuthInfo, createMcpHandler, type McpHttpHandler} from "@modelcontextprotocol/server";
import {useContextHandler} from "@tsed/platform-router";
import {attachUpstream} from "../../common/utils/attachUpstream.js";
import {hasUpstreamPlaceholders} from "../../common/utils/resolveUpstream.js";
import {createMcpServer, type CreateMcpServerOpts, resolveMcpServerOptions} from "../../common/utils/createMcpServer.js";
import {cors, preflight} from "../utils/cors.js";
import {PlatformMcpAuthService} from "./PlatformMcpAuthService.js";
import {methodNotAllowed} from "../utils/methodNotAllowed.js";
import {isModernProtocolRequest} from "../utils/isModernProtocolRequest.js";

/**
 * Platform module that mounts the MCP HTTP endpoint and forwards requests to the configured server instance.
 *
 * @module platform/mcp
 * @since 8.17.0
 */
export class PlatformMcpModule implements OnRoutesInit {
  protected settings = constant<PlatformMcpSettings | PlatformMcpSettings[]>("mcp", {});
  protected app = application();
  protected mcps: PlatformRouteDetails[] = [];
  protected platformAuthService = inject(PlatformMcpAuthService);
  private loaded = false;
  // the SDK handler of each endpoint with `modernProtocol`, by the resolved settings of the endpoint
  private readonly modernHandlers = new Map<CreateMcpServerOpts, McpHttpHandler>();
  private destroyed = false;

  $onRoutesInit() {
    if (this.loaded) {
      return;
    }

    const allSettings = ([] as PlatformMcpSettings[]).concat(this.settings);

    for (const opts of allSettings) {
      if (opts.enabled === false) {
        continue;
      }

      const path = opts.path || "/mcp";

      this.validate(path, opts);

      const resolvedSettings = {
        ...resolveMcpServerOptions(opts),
        path
      };

      if (this.platformAuthService.isOAuth(opts.auth)) {
        const metadataPath = this.platformAuthService.getProtectedResourceMetadataPath(path);

        this.app.get(
          metadataPath,
          useContextHandler(($ctx) => this.metadata(resolvedSettings, $ctx as PlatformContext))
        );

        this.mcps.push({
          method: "GET",
          name: "PlatformMcpModule.metadata()",
          url: metadataPath
        } as PlatformRouteDetails);
      }

      const corsMiddleware = cors(resolvedSettings.cors);
      const allow = opts.cors ? "POST, OPTIONS" : "POST";
      // one handler per endpoint: its subscription bus and `maxSubscriptions` limit are shared by the requests of the endpoint
      if (resolvedSettings.modernProtocol) {
        this.modernHandlers.set(resolvedSettings, this.createModernHandler(resolvedSettings));
      }

      this.app.post(
        path,
        useContextHandler(async ($ctx) => {
          corsMiddleware($ctx as PlatformContext);
          return this.dispatch(resolvedSettings, $ctx as PlatformContext);
        })
      );

      this.mcps.push({
        method: "POST",
        name: "PlatformMcpModule.dispatch()",
        url: path
      } as PlatformRouteDetails);

      // the endpoint is stateless: there is no event stream to open nor session to delete
      this.app.get(
        path,
        useContextHandler(($ctx) => {
          corsMiddleware($ctx as PlatformContext);

          return methodNotAllowed($ctx as PlatformContext, allow);
        })
      );

      this.app.delete(
        path,
        useContextHandler(($ctx) => {
          corsMiddleware($ctx as PlatformContext);

          return methodNotAllowed($ctx as PlatformContext, allow);
        })
      );

      if (opts.cors) {
        this.app.options(
          path,
          useContextHandler(($ctx) => {
            corsMiddleware($ctx as PlatformContext);

            return preflight($ctx as PlatformContext);
          })
        );
      }
    }

    this.loaded = true;
  }

  async $onDestroy() {
    this.destroyed = true;
    // ends the `subscriptions/listen` streams, which would otherwise keep the HTTP server open
    await Promise.all([...this.modernHandlers.values()].map((handler) => handler.close()));
  }

  $logRoutes(routes: PlatformRouteDetails[]) {
    return [...routes, ...this.mcps].filter(Boolean);
  }

  /**
   * Rejects a configuration that cannot work or would be unsafe, before any route is mounted.
   */
  protected validate(path: string, opts: PlatformMcpSettings) {
    const {auth} = opts;

    if (this.platformAuthService.isOAuth(auth)) {
      this.platformAuthService.validate(path, auth);
    } else if (auth && !auth.preAuth) {
      throw new Error(`MCP endpoint "${path}": auth requires an issuer, a preAuth check, or both.`);
    }

    if (opts.upstream && !opts.auth && hasUpstreamPlaceholders(opts.upstream)) {
      throw new Error(`MCP endpoint "${path}": the upstream uses \${OAUTH_*} placeholders but the endpoint declares no auth.`);
    }

    if (opts.modernProtocol && opts.transportOptions?.enableDnsRebindingProtection) {
      // the SDK handler does not read these options: a request could skip the check by naming 2026-07-28 in its header
      throw new Error(
        `MCP endpoint "${path}": enableDnsRebindingProtection does not apply to 2026-07-28 requests, which modernProtocol serves. ` +
          "Validate the Host and Origin headers in front of the endpoint instead, e.g. with hostHeaderValidation and originValidation of @modelcontextprotocol/node."
      );
    }
  }

  protected metadata(settings: CreateMcpServerOpts, $ctx: PlatformContext) {
    const auth = settings.auth as PlatformMcpAuthSettings;
    const resource = this.platformAuthService.getResourceUrl(auth);
    const body = this.platformAuthService.getProtectedResourceMetadata(auth, resource);

    return $ctx.response
      .status(200)
      .setHeaders({
        "content-type": "application/json",
        "cache-control": "public, max-age=3600",
        "access-control-allow-origin": "*"
      })
      .body(body);
  }

  protected async dispatch(settings: CreateMcpServerOpts, $ctx: PlatformContext) {
    const {auth} = settings;
    let authInfo: AuthInfo | undefined;

    if (auth?.preAuth) {
      authInfo = await this.platformAuthService.preAuth(auth.preAuth, $ctx);
    }

    if (auth && !authInfo) {
      if (!this.platformAuthService.isOAuth(auth)) {
        // the custom check did not authenticate the request and there is no OAuth to fall back on
        return $ctx.response.status(401).body({error: "unauthorized", error_description: "Authentication required"});
      }

      const result = await this.platformAuthService.verifyMcpRequest(auth, $ctx);

      if (result instanceof Response) {
        return $ctx.response
          .status(result.status)
          .setHeaders(Object.fromEntries(result.headers))
          .body(await result.text());
      }

      authInfo = result;
    }

    if (authInfo) {
      // the SDK transport reads `req.auth` and exposes it to handlers as `ctx.http.authInfo`
      ($ctx.getReq() as {auth?: AuthInfo}).auth = authInfo;
    }

    const modernHandler = this.modernHandlers.get(settings);

    if (modernHandler && isModernProtocolRequest($ctx.getReq().headers)) {
      return toNodeHandler(modernHandler, {maxRequestBodySize: settings.transportOptions?.maxRequestBodySize})(
        $ctx.getReq() as any,
        $ctx.getRes() as any,
        $ctx.request.body
      );
    }

    const server = createMcpServer(settings);

    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      ...settings.transportOptions
    });

    let closed = false;

    const closeServer = async () => {
      if (closed) {
        return;
      }

      closed = true;
      await server.close();
    };

    $ctx.getRes()?.once("close", closeServer);

    try {
      await attachUpstream(server, settings, authInfo);
      await server.connect(transport as any);
      await transport.handleRequest($ctx.getReq(), $ctx.getRes(), $ctx.request.body);
    } finally {
      if (settings.transportOptions?.enableJsonResponse !== false) {
        $ctx.getRes()?.off?.("close", closeServer);
        await closeServer();
      }
    }
  }

  /**
   * Creates the SDK handler that serves the requests of MCP 2026-07-28 or later of one endpoint, when `modernProtocol` is enabled. Such a request has no
   * session and no `initialize` handshake, and a connected transport cannot answer it: the SDK handler takes the place of the transport.
   *
   * The handler lives as long as the application. The factory builds the server of each request from the local declarations and the upstream, with the
   * identity the SDK passes through from `req.auth`.
   *
   * @param settings Resolved settings of the MCP endpoint.
   */
  protected createModernHandler(settings: CreateMcpServerOpts) {
    const {enableJsonResponse, keepAliveMs, maxRequestBodySize} = settings.transportOptions || {};

    return createMcpHandler(
      async ({authInfo}) => {
        const server = createMcpServer(settings);

        await attachUpstream(server, settings, authInfo);

        if (this.destroyed) {
          // `$onDestroy` closed the handler while the upstream was attaching: a stream opened now would never be closed
          await server.close();

          throw new Error("The server is shutting down");
        }

        return server;
      },
      {
        // older revisions keep the transport, with all of `transportOptions`
        legacy: "reject",
        ...(enableJsonResponse === false && {responseMode: "sse" as const}),
        ...(keepAliveMs !== undefined && {keepAliveMs}),
        ...(maxRequestBodySize !== undefined && {maxRequestBodySize}),
        onerror: (error) => logger().warn({event: "MCP_HANDLER_ERROR", error})
      }
    );
  }
}

injectable(PlatformMcpModule);
