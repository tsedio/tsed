import {OpenSpec2, OpenSpec3} from "@tsed/openspec";
import {type DeepMergeReducerCB, deepMerge, mergeReducerBuilder} from "@tsed/core";

const UNORDERED_ARRAY_KEYS = new Set(["enum", "required", "type"]);

function isDate(value: unknown): value is Date {
  return Object.prototype.toString.call(value) === "[object Date]";
}

function isRegExp(value: unknown): value is RegExp {
  return Object.prototype.toString.call(value) === "[object RegExp]";
}

function isArraySetEqual(a: unknown[], b: unknown[]): boolean {
  return a.every((item) => b.some((other) => isDeepEqual(item, other))) && b.every((item) => a.some((other) => isDeepEqual(item, other)));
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

  return keysA.every((key) => {
    if (!Object.hasOwn(recordB, key) || !Object.prototype.propertyIsEnumerable.call(recordB, key)) {
      return false;
    }

    const valueA = recordA[key];
    const valueB = recordB[key];

    if (UNORDERED_ARRAY_KEYS.has(key) && Array.isArray(valueA) && Array.isArray(valueB)) {
      return isArraySetEqual(valueA, valueB);
    }

    return isDeepEqual(valueA, valueB);
  });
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

  if (typeof current.type === "string" && current.type === value.type) {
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
