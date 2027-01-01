import {typeOf} from "./typeOf.js";

/**
 * Retrieves the property descriptor for a given property key from the target's inheritance chain.
 *
 * The closest class wins, as for a property access. The members of `Object.prototype` are ignored.
 *
 * @public
 * @since v7.0.0
 */
export function inheritedDescriptorOf(target: any, propertyKey: string): PropertyDescriptor | undefined {
  // typeOf() gives the parent class of a class prototype: start from the prototype itself to keep its own members
  let proto = target.constructor?.prototype === target ? target : typeOf(target)?.prototype;

  while (proto && proto !== Object.prototype) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, propertyKey);

    if (descriptor) {
      return descriptor;
    }

    proto = Object.getPrototypeOf(proto);
  }

  return undefined;
}
