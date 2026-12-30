import {
  AlterEndpointHandlersArg,
  PlatformHandlerMetadata,
  PlatformHandlerType,
  PlatformRouters,
  useResponseHandler
} from "@tsed/platform-router";
import {AnyPromiseResult, AnyToPromiseStatus} from "@tsed/core";
import {PlatformParams, PlatformParamsCallback} from "@tsed/platform-params";
import {Provider, ProviderScope, inject, injectable} from "@tsed/di";
import {$alter} from "@tsed/hooks";
import {AnyToPromiseWithCtx} from "../domain/AnyToPromiseWithCtx.js";
import {JsonOperationRoute} from "@tsed/schema";
import {PlatformAdapter} from "./PlatformAdapter.js";
import {PlatformContext} from "../domain/PlatformContext.js";
import {PlatformExceptions} from "@tsed/platform-exceptions";
import {PlatformResponseFilter} from "@tsed/platform-response-filter";
import {setResponseHeaders} from "../utils/setResponseHeaders.js";

/**
 * Platform Handler abstraction layer. Wrap original class method to a pure platform handler (Express, Koa, etc...).
 * @platform
 */
export class PlatformHandler {
  protected responseFilter = inject(PlatformResponseFilter);
  protected platformParams = inject(PlatformParams);
  protected platformExceptions = inject(PlatformExceptions);
  protected platformRouters = inject(PlatformRouters);

  constructor() {
    // configure the router module
    this.platformRouters.hooks
      .on("alterEndpointHandlers", (handlers: AlterEndpointHandlersArg, operationRoute: JsonOperationRoute) => {
        handlers = $alter("$alterEndpointHandlers", handlers, [operationRoute]);

        handlers.after.push(useResponseHandler(this.flush.bind(this) as any));

        return handlers;
      })
      .on("alterHandler", (handlerMetadata: PlatformHandlerMetadata) => {
        const handler = handlerMetadata.isInjectable() ? this.createHandler(handlerMetadata) : handlerMetadata.handler;
        handlerMetadata.compiledHandler = handler;
        return inject(PlatformAdapter).mapHandler(handler as any, handlerMetadata);
      });
  }

  createHandler(handlerMetadata: PlatformHandlerMetadata): any {
    const handler = this.platformParams.compileHandler(handlerMetadata);

    return ($ctx: PlatformContext) => {
      $ctx.handlerMetadata = handlerMetadata;

      return this.onRequest(handler, $ctx);
    };
  }

  /**
   * @param provider
   * @param propertyKey
   */
  createCustomHandler(provider: Provider, propertyKey: string) {
    const metadata = new PlatformHandlerMetadata({
      provider,
      type: PlatformHandlerType.CUSTOM,
      propertyKey
    });

    return this.createHandler(metadata);
  }

  /**
   * Call handler when a request his handle
   */
  async onRequest(handler: PlatformParamsCallback, $ctx: PlatformContext) {
    const {handlerMetadata} = $ctx;

    if (handlerMetadata.type === PlatformHandlerType.CTX_FN) {
      return handler({$ctx});
    }

    const resolver = new AnyToPromiseWithCtx($ctx);

    const response = await resolver.call(handler);
    // Note: restore previous handler metadata (for OIDC)
    $ctx.handlerMetadata = handlerMetadata;

    if (response.state === AnyToPromiseStatus.RESOLVED && !$ctx.isDone()) {
      return this.onResponse(response, $ctx);
    }
  }

  onResponse({status, data, headers}: AnyPromiseResult, $ctx: PlatformContext) {
    if (status) {
      $ctx.response.status(status);
    }

    if (headers) {
      $ctx.response.setHeaders(headers);
    }

    if (data !== undefined) {
      $ctx.data = data;
    }

    $ctx.error = null;

    // set headers each times that an endpoint is called
    if ($ctx.handlerMetadata.isEndpoint()) {
      setResponseHeaders($ctx);
    }
  }

  /**
   * Send the response to the consumer.
   * @protected
   * @param $ctx
   */
  async flush($ctx: PlatformContext) {
    if (!$ctx.error && !$ctx.isDone()) {
      try {
        const data = await this.responseFilter.transform($ctx.data, $ctx as any);
        $ctx.response.body(data);
      } catch (er) {
        $ctx.error = er;
      }
    }

    if ($ctx.error) {
      if ($ctx.isDone()) {
        this.abort($ctx);
      } else {
        this.platformExceptions.catch($ctx.error, $ctx);
      }
    }
  }

  /**
   * The response is already sent, aborted or finished, so the exception filters can't write the error anymore.
   * Log it and destroy the response, otherwise the client waits for the socket timeout.
   * @protected
   * @param $ctx
   */
  protected abort($ctx: PlatformContext) {
    const error = $ctx.error as any;
    const res = $ctx.getRes();

    $ctx.logger.error({
      event: "request.error",
      error_name: error?.name || error?.code,
      error_message: error?.message,
      error_stack: error?.stack
    });

    if (!res.destroyed && !res.writableEnded) {
      res.destroy(error);
    }
  }
}

injectable(PlatformHandler).scope(ProviderScope.SINGLETON);
