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
};

/**
 * Value of a removed type mapper slot: never registered in the mapper table, so the guard of the generated code
 * fails and the call goes through `execMapper()`, which fails as before when nothing registered the id again.
 */
function removedTypeMapper(): never {
  throw new Error("Removed type mapper");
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
   * The function each type mapper was registered with by `addTypeMapper()`, by id. The generated mappers call it
   * directly while `mappers[id]` is still this function.
   * @protected
   */
  protected typeMapperFns: Record<string, JsonMapperCallback<Options>> = {};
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
    this.addGlobal("execTypeMapper", this.execTypeMapper.bind(this));
    this.addGlobal("isObjectID", isObjectID);
    this.addGlobal("mappers", this.mappers);
    this.addGlobal("typeMapperFns", this.typeMapperFns);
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
    this.typeMapperFns[id] = fn;

    return this;
  }

  removeTypeMapper(model: Type<any> | string) {
    const store = this.cache.get(model);

    if (store) {
      const {id} = store.get("typeMapper")!;

      delete this.mappers[id];
      this.typeMapperFns[id] = removedTypeMapper;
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
    this.syncMapperTable();

    types.forEach((mapper, model) => {
      if (model !== Array && model !== Set && model !== Map && this.isTypeMapperOutdated(model, mapper, hasChanged)) {
        const entry = create(mapper, model, nameOf(model));

        this.addTypeMapper(model as any, entry.fn);
        this.typeMappers.set(model, entry);
      }
    });
  }

  /**
   * The generated mappers hold the mapper table and the type mapper slots they were compiled with. When a subclass
   * replaces `this.mappers`, the slots they hold are cleared, so their direct calls fall back to the current table,
   * and the next compiled mappers get the new table with slots for its type mappers.
   */
  private syncMapperTable() {
    const mappers = this.mappers;

    if (this.globals.mappers === mappers) {
      return;
    }

    const previous = this.typeMapperFns;
    this.typeMapperFns = {};

    Object.keys(previous).forEach((id) => {
      if (Object.prototype.hasOwnProperty.call(mappers, id)) {
        this.typeMapperFns[id] = mappers[id];
      }

      previous[id] = removedTypeMapper;
    });

    this.addGlobal("mappers", mappers);
    this.addGlobal("typeMapperFns", this.typeMapperFns);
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
   * Expression calling the mapper `id` on `key`, a variable read once per call. For a type mapper, it does what
   * `execMapper()` does: an ObjectID is mapped to its string (its marker read once), then the function registered by
   * `addTypeMapper()` is called directly, which lets V8 inline it at this call site, while the mapper table still holds
   * it. Otherwise the current mapper table is read, with the same arguments.
   */
  protected mapperCall(id: string, key: string, options: string) {
    const call = Writer.mapper(id, key, options);

    if (!Object.prototype.hasOwnProperty.call(this.typeMapperFns, id)) {
      return call;
    }

    const slot = JSON.stringify(id);
    const isObjectIDValue = `(typeof ${key} === "object" || typeof ${key} === "function") && isObjectID(${key})`;
    const directCall = `typeMapperFns[${slot}](${key}, ${options})`;

    return `${isObjectIDValue} ? ${key}.toString() : mappers[${slot}] === typeMapperFns[${slot}] ? ${directCall} : execTypeMapper(${slot}, ${key}, ${options})`;
  }

  /**
   * Assign to `key` the result of the mapper `id` (see `mapperCall()`).
   */
  protected callMapper(writer: Writer, id: string, key: string, ...options: string[]) {
    return writer.set(key, this.mapperCall(id, key, Writer.options(...options)));
  }

  /**
   * Call the mapper `id` of the current mapper table, once the value is known not to be an ObjectID.
   */
  protected execTypeMapper(id: string, value: any, options: Options) {
    return this.mappers[id](value, options);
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
