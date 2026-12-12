import {
  Type,
  ancestorsOf,
  classOf,
  getRandomId,
  hasJsonMethod,
  isClass,
  isCollection,
  isDate,
  isMomentObject,
  isMongooseObject,
  isNil,
  isObject,
  isObjectID,
  isString,
  nameOf,
  objectKeys
} from "@tsed/core";
import {JsonSchema} from "@tsed/schema";
import {PrimitiveMapper} from "../components/PrimitiveMapper.js";
import type {JsonMapperMethods} from "../interfaces/JsonMapperMethods.js";
import {Writer} from "./Writer.js";

/**
 * Signature exposed by compiled mappers. They accept an input value plus contextual options
 * and return the serialized/deserialized result.
 */
export type JsonMapperCallback<Options> = (input: any, options?: Options) => any;
/**
 * Executable mapper plus its unique identifier stored in the compiler cache.
 */
export type CachedJsonMapper<Options> = {
  id: string;
  fn: JsonMapperCallback<Options>;
};

/**
 * Cached mapper registry keyed by the groups fingerprint generated for a schema.
 */
export type CachedGroupsJsonMapper<Options> = Map<string, CachedJsonMapper<Options>>;

/**
 * A type mapper registered from the types container: the mapper, the name of its model and the function it was
 * registered with. Subclasses add the values their outdated check compares.
 */
export type TypeMapperEntry = {
  mapper: JsonMapperMethods;
  name: string;
  fn: JsonMapperCallback<any>;
  /**
   * The function returns what the built-in conversion of `name` returns, as long as the mapper method this conversion
   * depends on is the built-in one: the generated mappers may run the conversion inline (see `inlineTypeMapper()`).
   */
  inline?: boolean;
};

/**
 * The function registered for a type mapper the generated mappers can inline, the mapper it was built from, and the
 * built-in implementation of the method the inline conversion depends on.
 */
type InlineTypeMapperState = {fn: JsonMapperCallback<any> | null; mapper: any; builtin: Function};

function primitiveMethod(name: string): Function {
  return (PrimitiveMapper.prototype as any)[name];
}

/**
 * Base compiler that turns schema metadata into executable (de)serialization functions.
 * Subclasses supply `map`, `alterValue`, and `createMapper` implementations to specialize
 * the pipeline for serialization or deserialization.
 */
export abstract class JsonMapperCompiler<Options extends Record<string, any> = any> {
  /**
   * Cached mappers metadata
   * @protected
   */
  protected cache = new Map<Type<any> | string, CachedGroupsJsonMapper<Options>>();
  /**
   * Cached result of `getType()` by model. `getType()` walks the class ancestors
   * and runs for every value serialized without a schema, so it is resolved once per model.
   * @protected
   */
  protected types = new Map<Type<any>, Type<any>>();
  /**
   * The type mappers registered from the types container, with the function each one was registered with
   * @protected
   */
  protected typeMappers = new Map<any, TypeMapperEntry>();
  /**
   * Cached executable mappers by his id
   * @protected
   */
  protected mappers: Record<string, JsonMapperCallback<Options>> = {};
  /**
   * Ids registered by `addTypeMapper()`: the generated mappers call these mappers directly (see `mapperCall()`).
   * @protected
   */
  protected typeMapperIds = new Set<string>();
  /**
   * The built-in conversions the generated mappers run inline, by type mapper id (see `inlineTypeMapper()`).
   */
  private inlineConversions = new Map<
    string,
    {accepts: (key: string) => string; method: string; value?: (key: string, mapper: string) => string; state: InlineTypeMapperState}
  >();
  /**
   * Cached schemas
   * @protected
   */
  protected schemes: Record<string, any> = {};

  /**
   * Cached classes by his id
   * @protected
   */
  protected constructors: Record<string, Type<any>> = {};
  /**
   * Global variables available in the mapper
   * @protected
   */
  protected globals: Record<string, any> = {
    isCollection,
    isClass,
    isObject,
    classOf,
    nameOf,
    hasJsonMethod,
    isMongooseObject,
    isNil,
    isDate,
    objectKeys,
    isMomentObject
  };

  constructor() {
    this.addGlobal("alterIgnore", this.alterIgnore.bind(this));
    this.addGlobal("alterValue", this.alterValue.bind(this));
    this.addGlobal("execMapper", this.execMapper.bind(this));
    this.addGlobal("compileAndMap", this.map.bind(this));
    this.addGlobal("compiler", this);
    this.addGlobal("isObjectID", isObjectID);

    // the built-in conversion returns a string, a number other than NaN or a boolean as is
    this.inlineTypeMapper("String", {accepts: (key) => `typeof ${key} === "string"`, method: "String", builtin: primitiveMethod("String")});
    this.inlineTypeMapper("Number", {
      accepts: (key) => `typeof ${key} === "number" && ${key} === ${key}`,
      method: "Number",
      builtin: primitiveMethod("Number")
    });
    this.inlineTypeMapper("Boolean", {
      accepts: (key) => `typeof ${key} === "boolean"`,
      method: "Boolean",
      builtin: primitiveMethod("Boolean")
    });
  }

  addTypeMapper(model: Type<any> | string, fn: any) {
    const id = nameOf(model);

    this.cache.set(
      model,
      new Map().set("typeMapper", {
        id,
        fn
      })
    );

    this.mappers[id] = fn;
    this.typeMapperIds.add(id);

    return this;
  }

  removeTypeMapper(model: Type<any> | string) {
    const store = this.cache.get(model);

    if (store) {
      const {id} = store.get("typeMapper")!;

      delete this.mappers[id];
      this.cache.delete(model);
    }
  }

  addGlobal(key: string, value: any) {
    this.globals[key] = value;

    return this;
  }

  compileMapper(
    mapper: string,
    {
      id,
      groupsId,
      storeGroups
    }: {
      id: string;
      groupsId: string;
      model: Type<any> | string;
      storeGroups: CachedGroupsJsonMapper<Options>;
    }
  ) {
    const {globals, schemes} = this;

    const injectGlobals = Object.keys(globals)
      .map((name) => {
        return `const ${name} = globals.${name};`;
      })
      .join("\n");

    const compileMapper = new Function(
      "globals",
      "storeGroups",
      "schemes",
      "groupsId",
      "id",
      `${injectGlobals}
      storeGroups.set(groupsId, {id, fn: (${mapper})});
      return storeGroups.get(groupsId);`
    ) as (
      globals: Record<string, any>,
      storeGroups: CachedGroupsJsonMapper<Options>,
      schemes: Record<string, any>,
      groupsId: string,
      id: string
    ) => CachedJsonMapper<Options>;

    const store = compileMapper(globals, storeGroups, schemes, groupsId, id)!;

    this.mappers[id] = store.fn;

    return store;
  }

  createContext(options: Options) {
    const {cache} = this;

    return {
      ...options,
      cache
    };
  }

  compile(
    model: Type<any> | string,
    groups: false | string[],
    opts: {
      mapper?: any;
    } = {}
  ): CachedJsonMapper<Options> {
    const token = isString(model) ? model : this.resolveType(model);

    const groupsId = this.getGroupsId(groups);
    let storeGroups = this.cache.get(token) || this.cache.get(nameOf(token));

    if (!storeGroups) {
      storeGroups = new Map();
      this.cache.set(token, storeGroups);
    }

    if (storeGroups.has("typeMapper")) {
      return storeGroups.get("typeMapper")!;
    }

    // generate mapper for the given groups
    if (!storeGroups.has(groupsId)) {
      const id = this.getId(token, groupsId);

      // prevent circular dependencies
      storeGroups.set(groupsId, {
        id
      } as any);

      const mapper = opts.mapper ? opts.mapper(id, groups) : this.createMapper(token as Type<any>, id, groups);

      try {
        return this.compileMapper(mapper, {id, groupsId, model: token, storeGroups});
      } catch (err) {
        throw new Error(`Fail to compile mapper for ${nameOf(model)}. See the error above: ${(err as Error).message}.\n${mapper}`);
      }
    }

    return storeGroups!.get(groupsId)!;
  }

  /**
   * Register the type mappers of the types container (Array, Set and Map excepted: the compiler maps them itself).
   * A type mapper is registered again only when it is outdated, so `map()` does not rebuild them on every call.
   *
   * @param types The type mappers by model.
   * @param create Build the entry, and the function, a type mapper is registered with.
   * @param hasChanged Tell whether the mapper changed since its entry was built, beyond being replaced by another mapper.
   * Omit it when the registered function follows the mapper methods by itself.
   */
  protected syncTypeMappers<Entry extends TypeMapperEntry>(
    types: Map<Type | Symbol | string, JsonMapperMethods>,
    create: (mapper: JsonMapperMethods, model: any, name: string) => Entry,
    hasChanged?: (entry: Entry, mapper: JsonMapperMethods) => boolean
  ) {
    types.forEach((mapper, model) => {
      if (model !== Array && model !== Set && model !== Map && this.isTypeMapperOutdated(model, mapper, hasChanged)) {
        const entry = create(mapper, model, nameOf(model));

        this.addTypeMapper(model as any, entry.fn);
        this.typeMappers.set(model, entry);

        const inline = this.inlineConversions.get(entry.name);

        if (inline) {
          inline.state.fn = entry.inline ? entry.fn : null;
          inline.state.mapper = mapper;
        }
      }
    });
  }

  /**
   * A type mapper must be registered again when it was never registered, when the mapper was replaced or changed,
   * or when its entry was replaced or removed from the cache.
   */
  private isTypeMapperOutdated<Entry extends TypeMapperEntry>(
    model: any,
    mapper: JsonMapperMethods,
    hasChanged?: (entry: Entry, mapper: JsonMapperMethods) => boolean
  ) {
    const registered = this.typeMappers.get(model) as Entry | undefined;

    if (!registered) {
      return true;
    }

    return (
      registered.mapper !== mapper ||
      !!hasChanged?.(registered, mapper) ||
      // two models with the same name (Date and "Date") share the mapper table entry: the last registered one wins
      this.cache.get(model)?.get("typeMapper")?.fn !== registered.fn ||
      this.mappers[registered.name] !== registered.fn
    );
  }

  /**
   * Expression calling the mapper `id` on `key`, a variable. For a type mapper, it does what `execMapper()` does, at
   * this call site: an ObjectID is mapped to its string, then the mapper is read from the current mapper table and
   * called. A call site per property, with a constant id, lets V8 inline the mapper, which the shared lookup of
   * `execMapper()` prevents. Any other id (a compiled model) goes through `execMapper()`, and so does an empty id (a
   * type mapper registered for an anonymous class), which `execMapper()` replaces with the type of the value.
   */
  protected mapperCall(id: string, key: string, options: string) {
    if (!id || !this.typeMapperIds.has(id)) {
      return Writer.mapper(id, key, options);
    }

    const current = `compiler.mappers[${JSON.stringify(id)}]`;
    const isObjectIDValue = `(typeof ${key} === "object" || typeof ${key} === "function") && isObjectID(${key})`;
    const call = `${isObjectIDValue} ? ${key}.toString() : ${current}(${key}, ${options})`;
    const inline = this.inlineConversions.get(id);

    if (!inline) {
      return call;
    }

    const state = `inline${id}`;
    const isBuiltin = `${current} === ${state}.fn && ${state}.mapper.${inline.method} === ${state}.builtin`;

    return `${inline.accepts(key)} && ${isBuiltin} ? ${inline.value ? inline.value(key, `${state}.mapper`) : key} : ${call}`;
  }

  /**
   * Let the generated mappers run the built-in conversion of the type mapper `id` inline, without calling the type mapper
   * and without building its options. The inline conversion runs only for a value `accepts` holds for, while the current
   * mapper of `id` is the function registered for an entry flagged `inline`, and while the `method` of its mapper is
   * still `builtin`: both are read for each value, so a mapper replaced, removed or changed, even during a mapping, is
   * called as before.
   *
   * @param id The type mapper id.
   * @param conversion `accepts` gives the condition on the value `key`, `value` the inline result (`key` itself by
   * default) from the expression `mapper` of the type mapper instance.
   */
  protected inlineTypeMapper(
    id: string,
    conversion: {accepts: (key: string) => string; method: string; builtin: Function; value?: (key: string, mapper: string) => string}
  ) {
    const state: InlineTypeMapperState = {fn: null, mapper: null, builtin: conversion.builtin};

    this.inlineConversions.set(id, {...conversion, state});
    this.addGlobal(`inline${id}`, state);

    return this;
  }

  /**
   * Assign to `key` the result of the mapper `id` (see `mapperCall()`).
   */
  protected callMapper(writer: Writer, id: string, key: string, ...options: string[]) {
    return writer.set(key, this.mapperCall(id, key, Writer.options(...options)));
  }

  protected execMapper(id: string, value: any, options: Options) {
    // a primitive has no own _bsontype: check objects only
    if ((typeof value === "object" || typeof value === "function") && isObjectID(value)) {
      return value.toString();
    }

    return this.mappers[id || nameOf(classOf(value))](value, options);
  }

  protected abstract map(input: any, options: Options): any;

  protected abstract alterValue(schemaId: string, value: any, options: Options): any;

  protected abstract createMapper(model: Type<any>, id: string, groups: false | string[]): string;

  protected resolveType(model: Type<any>) {
    let type = this.types.get(model);

    if (type === undefined) {
      type = this.getType(model);
      this.types.set(model, type);
    }

    return type;
  }

  protected getType(model: Type<any>) {
    if (!model) {
      return Object;
    }

    if (isClass(model) && !isCollection(model)) {
      const type = [Array, Map, Set].find((t) => ancestorsOf(model).includes(t));

      if (type) {
        return type;
      }
    }

    return model;
  }

  protected alterIgnore(id: string, options: Options) {
    let result = this.schemes[id]?.$hooks?.alter("ignore", false, [options]);

    if (result) {
      return result;
    }
  }

  protected alterGroups(schema: JsonSchema, groups: false | string[]) {
    if (groups !== false) {
      return schema.$hooks.alter("groups", false, [groups]);
    }

    return false;
  }

  protected getGroupsId(groups: false | string[]) {
    if (groups === false) {
      return "default";
    }

    if (groups.length === 0) {
      return "-";
    }

    return groups.join(",");
  }

  protected getId(model: Type<any> | string, groupsId: string) {
    return `${isString(model) ? model : nameOf(model)}:${getRandomId()}:${groupsId}`;
  }

  protected getSchemaId(id: string, propertyKey: string) {
    return `${id}:${propertyKey}`;
  }
}
