import {OpenSpec2, OpenSpec3} from "@tsed/openspec";
import {deepMerge, type DeepMergeReducerCB, mergeReducerBuilder} from "@tsed/core";

/**
 * @ignore
 */
const isSameScheme = (current: any, value: any) => {
  if (current.type && current.type && current.type === value.type && value.type === "array") {
    return JSON.stringify(current.items) === JSON.stringify(value.items);
  }

  return (current.type && current.type === value.type) || (current.$ref && current.$ref === value.$ref);
};

/**
 * Merges an item of a oneOf/anyOf/allOf list into the matching item of the other list. An identical item wins;
 * otherwise items are matched by type or $ref, but only when the match is unambiguous. Several items of the same
 * type (e.g. `anyOf: [{type: "string", format: "email"}, {type: "string", const: ""}]`) are kept apart.
 * @ignore
 */
export const schemesReducer: DeepMergeReducerCB = (collection, value, options) => {
  let index = collection.findIndex((item) => JSON.stringify(item) === JSON.stringify(value));

  if (index === -1) {
    const matches = collection.filter((item) => isSameScheme(item, value));
    index = matches.length === 1 ? collection.indexOf(matches[0]) : -1;
  }

  if (index === -1) {
    return [...collection, value];
  }

  collection[index] = deepMerge(collection[index], value, options);

  return collection;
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
  allOf: schemesReducer,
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
