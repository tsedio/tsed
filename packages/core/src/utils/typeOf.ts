/**
 * Returns the class of a value, read from its prototype chain. Unlike `classOf`, the own `constructor` and
 * `prototype` keys of an object are ignored, so a plain object holding them (user data) gives `Object`.
 * A class is returned as is, a function without prototype gives `Function`, an object without prototype
 * gives `Object` and a primitive gives its wrapper class (`String`, `Number`...).
 *
 * @param value Any value except `null` and `undefined`.
 * @returns The class of the value.
 */
export function typeOf(value: any): any {
  if (typeof value === "object") {
    return Object.getPrototypeOf(value)?.constructor ?? Object;
  }

  // a primitive has no own keys: its constructor comes from its wrapper prototype
  return typeof value === "function" && value.prototype ? value : value.constructor;
}
