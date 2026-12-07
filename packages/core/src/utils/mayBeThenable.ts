/**
 * Checks if `await` could adopt a value: any object or function, `null` excepted.
 *
 * A `then` method may come from an accessor, a subclass or a Proxy that does not report it, so only `await` itself can
 * tell, reading `then` once. Use it to skip the microtask ticks of an `await` on a primitive. A `then` added to
 * `Number.prototype` or `String.prototype` is not supported.
 *
 * Unlike {@link isPromise}, it does not read `then`, and it accepts an object with a `subscribe()` method.
 *
 * @public
 * @since v8.51.0
 */
export function mayBeThenable(value: any): value is object {
  return value !== null && (typeof value === "object" || typeof value === "function");
}
