import {OpenSpec2, OpenSpec3} from "@tsed/openspec";
import {type DeepMergeReducerCB, deepMerge, mergeReducerBuilder} from "@tsed/core";

function isDate(value: unknown): value is Date {
  return Object.prototype.toString.call(value) === "[object Date]";
}

function isRegExp(value: unknown): value is RegExp {
  return Object.prototype.toString.call(value) === "[object RegExp]";
}

function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }

  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }

    return a.every((item, index) => isDeepEqual(item, b[index]));
  }

  if (isDate(a) || isDate(b)) {
    return isDate(a) && isDate(b) && Object.is(a.getTime(), b.getTime());
  }

  if (isRegExp(a) || isRegExp(b)) {
    return isRegExp(a) && isRegExp(b) && a.source === b.source && a.flags === b.flags;
  }

  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  const keysA = Object.keys(recordA).filter((key) => recordA[key] !== undefined);
  const keysB = Object.keys(recordB).filter((key) => recordB[key] !== undefined);

  if (keysA.length !== keysB.length) {
    return false;
  }

  return keysA.every(
    (key) =>
      Object.hasOwn(recordB, key) && Object.prototype.propertyIsEnumerable.call(recordB, key) && isDeepEqual(recordA[key], recordB[key])
  );
}

/**
 * @ignore
 */
export const schemesReducer: DeepMergeReducerCB = (collection, value) => {
  if (collection.some((item) => isDeepEqual(item, value))) {
    return collection;
  }

  return [...collection, value];
};

const allOfTypeOrRefReducer = mergeReducerBuilder((current, value) => {
  if (!current || !value || typeof current !== "object" || typeof value !== "object") {
    return isDeepEqual(current, value);
  }

  if (current.type && isDeepEqual(current.type, value.type)) {
    if (value.type === "array") {
      return isDeepEqual(current.items, value.items);
    }

    return true;
  }

  return Boolean(current.$ref && current.$ref === value.$ref);
});

/**
 * @ignore
 */
export const allOfReducer: DeepMergeReducerCB = (collection, value, options = {}) => {
  if (collection.some((item) => isDeepEqual(item, value))) {
    return collection;
  }

  return allOfTypeOrRefReducer(collection, value, options);
};

/**
 * @ignore
 */
export const parameters = mergeReducerBuilder((current, value) => current.in === value.in && current.name === value.name);

/**
 * @ignore
 */
export const security = mergeReducerBuilder((current, value) => {
  return !!Object.keys(value).find((key) => !!current[key]);
});

/**
 * @ignore
 */
export const tagsReducer = mergeReducerBuilder((current, value) => current.name === value.name);

/**
 * @ignore
 */
const SPEC_REDUCERS = {
  security,
  parameters,
  oneOf: schemesReducer,
  anyOf: schemesReducer,
  allOf: allOfReducer,
  tags: tagsReducer
};

/**
 * Merge two spec
 * @param spec
 * @param input
 */
export function mergeSpec<Spec = OpenSpec2 | OpenSpec3>(spec: Partial<Spec>, input: Partial<Spec>): Partial<Spec> {
  return deepMerge(spec, input, {
    reducers: SPEC_REDUCERS as any,
    cleanUndefinedProps: true
  });
}
