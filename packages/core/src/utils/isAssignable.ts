import {inheritedDescriptorOf} from "./inheritedDescriptorOf.js";

/**
 * Checks whether a key coming from external data can be set on an object without shadowing one of its inherited members.
 *
 * An own key, a key unknown to the prototype chain and an inherited accessor with a setter are assignable. An inherited
 * method, getter without setter, prototype value or member of `Object.prototype` is not.
 *
 * It does not check that an own property is writable.
 *
 * @public
 * @see inheritedDescriptorOf
 */
export function isAssignable(obj: any, key: string): boolean {
  return Object.hasOwn(obj, key) || !(key in Object(obj)) || !!inheritedDescriptorOf(obj, key)?.set;
}
