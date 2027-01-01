import {inheritedDescriptorOf} from "./inheritedDescriptorOf.js";

/**
 * Checks if a property is enumerable on an object, considering its prototype chain.
 *
 * @public
 * @since v7.0.0
 */
export function isEnumerable(obj: any, key: string) {
  // an own property shadows any prototype member with the same name
  if (Object.prototype.hasOwnProperty.call(obj, key)) {
    return Object.prototype.propertyIsEnumerable.call(obj, key);
  }

  return !!inheritedDescriptorOf(obj, key)?.enumerable;
}
