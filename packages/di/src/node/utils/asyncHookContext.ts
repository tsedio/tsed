import {AsyncLocalStorage, AsyncResource} from "node:async_hooks";
import {$asyncAlter, hooks} from "@tsed/hooks";
import type {DIContext} from "../../common/domain/DIContext.js";
import {InjectorService, setContextLocalsResolver} from "../../common/index.js";

const storage: AsyncLocalStorage<{current: DIContext | undefined}> = new AsyncLocalStorage();

export function getAsyncStore() {
  return storage;
}

export function useContextRef() {
  return getAsyncStore().getStore();
}

export function getContext<Context = DIContext>(initialValue?: DIContext): Context | undefined {
  return initialValue || (useContextRef()?.current as any);
}

export async function runInContext<Result = unknown>(
  ctx: DIContext | undefined,
  cb: (...args: unknown[]) => Result,
  injector?: InjectorService
): Promise<Result> {
  const ref = useContextRef();

  if (ref) {
    ctx && setContext(ctx);
    return cb();
  } else {
    injector = ctx?.injector || injector;

    // Skip the async alter (one more promise per request) when no module listens to $alterRunInContext.
    if (injector && hooks.has("$alterRunInContext")) {
      cb = (await $asyncAlter("$alterRunInContext", [cb])) || cb;
    }

    return storage.run({current: ctx}, cb);
  }
}

export function setContext(ctx: DIContext) {
  const ref = useContextRef();

  if (ref && !ref.current) {
    ref.current = ctx;
  }
}

/**
 * @deprecated
 */
export function bindContext(cb: any) {
  return AsyncResource.bind(cb);
}

// inject() resolves REQUEST-scoped providers in the container of the current request
setContextLocalsResolver(() => getContext()?.container);
