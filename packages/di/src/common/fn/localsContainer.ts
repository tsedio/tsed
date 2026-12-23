import {InjectorService} from "../services/InjectorService.js";
import {LocalsContainer} from "../domain/LocalsContainer.js";
import type {UseImportTokenProviderOpts} from "../interfaces/ImportTokenProviderOpts.js";
import type {TokenProvider} from "../interfaces/TokenProvider.js";
import {injector} from "./injector.js";

let globalLocals: LocalsContainer | undefined;
let globalInvOpts: any = {};
const stagedLocals: LocalsContainer[] = [];
// providers given to localsContainer({providers}) (DITest mocks)
let overrides: UseImportTokenProviderOpts[] | undefined;
// returns the container of the current request context; plugged by the node entry, unset in the browser
let contextLocals: () => LocalsContainer | undefined = () => undefined;

/**
 * Set the function that returns the locals container of the current request context.
 *
 * @ignore
 */
export function setContextLocalsResolver(resolver: () => LocalsContainer | undefined) {
  contextLocals = resolver;
}

/**
 * Return the locals container used by `inject()` for a token when no locals are given:
 * the global container when it holds the token (DITest / `localsContainer({providers})` mocks),
 * then the container of the current request context, then the global container.
 *
 * @ignore
 */
export function resolveLocals(token: TokenProvider) {
  const locals = localsContainer();

  if (locals.has(token)) {
    return locals;
  }

  const requestLocals = contextLocals();

  if (!requestLocals) {
    return locals;
  }

  // the injector reads only the given container, so the dependencies of the token must find the mocks there too
  overrides?.forEach(({token, use}) => !requestLocals.has(token) && requestLocals.set(token, use));

  return requestLocals;
}

/**
 * Get or create the current locals container for request-scoped providers.
 *
 * Returns the global locals container used for storing request-scoped provider instances.
 * Can optionally create a new container with custom providers.
 *
 * ### Usage
 *
 * ```typescript
 * import {localsContainer} from "@tsed/di";
 *
 * // Get current locals
 * const locals = localsContainer();
 *
 * // Create with custom providers
 * const locals = localsContainer({
 *   providers: [{token: MyService, use: mockInstance}],
 *   rebuild: true
 * });
 * ```
 *
 * @param options Configuration options
 * @param options.providers Optional array of provider overrides
 * @param options.rebuild Whether to mark providers for rebuilding
 * @returns The locals container instance
 * @public
 */
export function localsContainer({
  providers,
  rebuild
}: {
  providers?: UseImportTokenProviderOpts[];
  rebuild?: boolean;
} = {}) {
  if (!globalLocals || providers) {
    globalLocals = new LocalsContainer();
    globalLocals.isGlobal = true;

    overrides = providers;

    if (providers) {
      providers.forEach((p) => {
        globalLocals!.set(p.token, p.use);
      });

      globalLocals.set(InjectorService, injector());
    }

    if (rebuild) {
      globalInvOpts.rebuild = rebuild;
    }
  }

  return globalLocals;
}

export function invokeOptions() {
  return {...globalInvOpts};
}

/**
 * Detach and stage the current locals container.
 *
 * Removes the global locals reference and saves it for cleanup.
 * Used internally to manage request scope lifecycle.
 *
 * @public
 */
export function detachLocalsContainer() {
  globalLocals && stagedLocals.push(globalLocals);
  globalLocals = undefined;
  globalInvOpts = {};
  overrides = undefined;
}

export function cleanAllLocalsContainer() {
  detachLocalsContainer();
  stagedLocals.map((item) => item.clear());
}
