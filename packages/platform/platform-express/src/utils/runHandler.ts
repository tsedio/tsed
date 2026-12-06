import {chain} from "@tsed/core";
import type {PlatformContext} from "@tsed/platform-http";
import {PlatformHandlerMetadata, PlatformHandlerType} from "@tsed/platform-router";

function callNext(next: any, metadata: PlatformHandlerMetadata, $ctx: PlatformContext) {
  if (metadata.type !== PlatformHandlerType.RESPONSE_FN) {
    return next && $ctx.error && !$ctx.isDone() ? next($ctx.error) : next();
  }
}

/**
 * Call a Ts.ED handler, then Express next(): in the same tick when the handler is synchronous, once its promise
 * settles otherwise. `$ctx.error` is the error of the handler, or undefined when it succeeds.
 *
 * The handler already normalizes its result with AnyToPromise: only its completion and its error matter here.
 * @ignore
 */
export function runHandler(handler: Function, metadata: PlatformHandlerMetadata, $ctx: PlatformContext, next: any) {
  const done = (error?: unknown) => {
    $ctx.error = error;

    return callNext(next, metadata, $ctx);
  };

  let result: unknown;

  // next() stays out of the try/catch: an error it throws is not an error of the handler
  try {
    result = handler($ctx);
  } catch (er) {
    return done(er);
  }

  return chain(result, () => done(), done);
}
