/**
 * Returns the first prototype to read: the one of a class, a class prototype itself, or the one of an instance. An own
 * `prototype` or `constructor` key of an instance (external data) does not change the result, unlike with `classOf()`.
 */
function firstPrototypeOf(target: any) {
  if (typeof target === "function" && target.prototype) {
    return target.prototype;
  }

  return target.constructor?.prototype === target ? target : Object.getPrototypeOf(target);
}

/**
 * Retrieves the property descriptor for a given property key from the target's inheritance chain.
 *
 * The closest class wins, as for a property access. The members of `Object.prototype` are ignored.
 *
 * @public
 * @since v7.0.0
 */
export function inheritedDescriptorOf(target: any, propertyKey: string): PropertyDescriptor | undefined {
  let proto = firstPrototypeOf(target);

  while (proto && proto !== Object.prototype) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, propertyKey);

    if (descriptor) {
      return descriptor;
    }

    proto = Object.getPrototypeOf(proto);
  }

  return undefined;
}
