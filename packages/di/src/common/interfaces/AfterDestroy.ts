/**
 * Lifecycle hook interface for cleanup logic that must wait for the `$onDestroy` hooks.
 *
 * Implement this interface to release a resource that other providers can still use in their own `$onDestroy` hook.
 * The `$afterDestroy` method is called automatically during application shutdown, once the `$onDestroy` hook of every
 * singleton provider has settled. A listener added with `$on()` or `$once()` is not always waited for.
 * It is not called on request-scoped providers.
 *
 * ### Usage
 *
 * ```typescript
 * import {Injectable, AfterDestroy} from "@tsed/di";
 *
 * @Injectable()
 * class MyConnection implements AfterDestroy {
 *   async $afterDestroy() {
 *     // The other providers no longer need the connection
 *     await this.disconnect();
 *   }
 * }
 * ```
 *
 * @public
 */
export interface AfterDestroy {
  $afterDestroy(): Promise<any> | void;
}
