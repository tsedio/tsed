import {Adapter, AdapterConstructorOptions, AdapterModel} from "@tsed/adapters";
import type {ChainableCommander, Redis} from "ioredis";
import {IOREDIS_CONNECTIONS, IORedis} from "@tsed/ioredis";
import {Opts, injectMany} from "@tsed/di";
import {cleanObject, isObject, isString} from "@tsed/core";
import {Hooks} from "@tsed/hooks";
import {v4 as uuid} from "uuid";

const flatKeys = (keys: [Error | null, string[]][]): string[] => {
  return keys.flatMap(([, result]) => result).filter(Boolean);
};

// Redis reads these characters as wildcards in a KEYS pattern, so a looked up value has to escape them to match itself only
const escapeGlob = (value: unknown) => String(value).replace(/[*?[\]\\]/g, "\\$&");

export interface OIRedisAdapterConstructorOptions extends AdapterConstructorOptions {
  connectionName?: string;
  keyPrefix?: string;
  useHash?: boolean;
}

export class OIRedisAdapter<Model extends AdapterModel> extends Adapter<Model> {
  readonly hooks = new Hooks();
  readonly connectionName: string;
  readonly connection: IORedis;
  readonly keyPrefix: string;
  protected useHash: boolean = false;

  constructor(@Opts options: OIRedisAdapterConstructorOptions) {
    super(options as any);

    this.useHash = Boolean(options.useHash);
    this.connectionName = options.connectionName || "default";
    this.keyPrefix = options.keyPrefix || "";
    this.connection = injectMany<IORedis>(IOREDIS_CONNECTIONS).find((connection) => connection.name === this.connectionName)!; // || connections[0];
  }

  get db(): Redis {
    return this.connection;
  }

  key(id: string) {
    return this.prefix(`${this.collectionName}:${id}`);
  }

  prefix(key: string) {
    return this.keyPrefix ? `${this.keyPrefix}:${key}` : key;
  }

  public create(payload: Partial<Model>, expiresAt?: Date): Promise<Model> {
    delete payload._id;
    return this.insert(payload, expiresAt);
  }

  public async upsert(id: string, payload: Model, expiresAt?: Date): Promise<Model> {
    const item = await this.findById(id);

    if (!item) {
      payload._id = id;

      return this.insert(payload, expiresAt);
    }

    return this.update(id, payload, expiresAt) as unknown as Promise<Model>;
  }

  public update(id: string, payload: Model, expiresAt?: Date): Promise<Model | undefined> {
    return this.updateOne({_id: id}, payload, expiresAt);
  }

  public async updateOne(predicate: Partial<Model & any>, payload: Model, expiresAt?: Date): Promise<Model | undefined> {
    const item = await this.findOne(predicate);

    if (!item) {
      return undefined;
    }

    Object.assign(item, cleanObject(payload), {
      _id: item._id
    });

    return this.insert(item, expiresAt, await this.getAllIndex(item._id));
  }

  async findOne(predicate: Partial<Model & any>): Promise<Model | undefined> {
    const {_id, ...props} = predicate;

    if (_id) {
      return this.findById(_id);
    }

    const keys = Object.keys(props);
    const foundKeys = await this.findKeys(props);

    if (!foundKeys.length || foundKeys.length < keys.length) {
      return undefined;
    }

    const counts = new Map<string, number>();

    for (const key of foundKeys) {
      const id = this.extractIdFromIndexedKey(key);

      if (!id) {
        continue;
      }

      const count = (counts.get(id) || 0) + 1;

      if (count === keys.length) {
        return this.findById(id);
      }

      counts.set(id, count);
    }

    return undefined;
  }

  async findById(_id: string): Promise<Model | undefined> {
    const key = this.key(_id);

    const item = this.useHash ? await this.db.hgetall(key) : await this.db.get(key);

    // hgetall returns an empty object when there are no results, so we need to check for that.
    if (!item || (this.useHash && isObject(item) && Object.keys(item).length === 0)) {
      return undefined;
    }

    if (isString(item)) {
      return this.deserialize(JSON.parse(item));
    }

    const {payload, ...rest} = item;

    return {
      ...rest,
      ...(payload ? JSON.parse(payload) : {})
    };
  }

  public async findAll(predicate: Partial<Model & any> = {}): Promise<Model[]> {
    const {_id, ...props} = predicate;

    if (_id) {
      const item = await this.findById(_id);
      return item ? [item] : [];
    }

    const keys = Object.keys(props);

    if (keys.length === 0) {
      return this.getAll();
    }

    return this.findAllBy(props);
  }

  public async deleteOne(predicate: Partial<Model & any>): Promise<Model | undefined> {
    const item = await this.findOne(predicate);

    if (item) {
      const id = this.key(item._id);
      const indexIds = await this.getAllIndex(item._id);

      await this.db.del(id, ...indexIds);

      return this.deserialize(item);
    }
  }

  public deleteById(_id: string): Promise<Model | undefined> {
    return this.deleteOne({_id} as any);
  }

  public async deleteMany(predicate: Partial<Model>): Promise<Model[]> {
    const items = await this.findAll(predicate);
    const ids: string[] = [];
    const results = items.map((item) => {
      ids.push(this.key(item._id));
      return this.deserialize(item);
    });
    const pipeline = this.db.pipeline();

    items.forEach((item) => {
      this.getAllIndex(item._id, pipeline);
    });

    const indexKeys = flatKeys((await pipeline.exec()) as any[]);

    if (ids.length || indexKeys.length) {
      await this.db.del(...ids, ...indexKeys);
    }

    return results;
  }

  protected extractIdFromIndexedKey(key: string) {
    const parts = key.split(":");
    const collectionIndex = parts.lastIndexOf(this.collectionName);

    return collectionIndex > -1 ? parts[collectionIndex + 1] : undefined;
  }

  protected async findKeys(props: any): Promise<string[]> {
    const keys: any[] = Object.keys(props);
    const pipeline = this.db.pipeline();

    this.indexes
      .filter(({propertyKey}) => keys.includes(propertyKey))
      .forEach(({propertyKey}) => {
        const value = escapeGlob(props[propertyKey]);
        const patterns = this.getIndexedKey("*", propertyKey, value);

        pipeline.keys(patterns);
      });

    const results = await pipeline.exec();

    return flatKeys(results as any[]);
  }

  protected async insert(payload: Partial<Model>, expiresAt?: Date, staleKeys: string[] = []) {
    const id = (payload._id = payload._id || uuid());

    // in seconds, the unit of Redis EXPIRE and TTL (also passed to the insert hooks); at least 1 so a past date never makes the key permanent
    const expiresIn = expiresAt ? Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000)) : null;

    await this.validate(payload as Model);

    const multi = this.db.multi();
    const key = this.key(id);

    const strPayload = JSON.stringify(this.serialize(payload));

    this.useHash ? await multi.hset(key, {payload: strPayload}) : await multi.set(key, strPayload);

    if (expiresIn) {
      multi.expire(key, expiresIn);
    }

    if (staleKeys.length) {
      multi.del(staleKeys);
    }

    this.indexes.forEach(({propertyKey}) => {
      const value = payload[propertyKey];
      const indexedKey = this.getIndexedKey(id, propertyKey, value);

      multi.set(indexedKey, id);
      expiresIn && multi.expire(indexedKey, expiresIn);
    });

    await this.hooks.asyncAlter("insert", multi, [payload, expiresIn]);

    await multi.exec();

    const result = this.deserialize(payload, {useAlias: false});

    await this.hooks.asyncEmit("afterInsert", [result]);

    return result;
  }

  protected getAllIndex(id: string): Promise<string[]>;
  protected getAllIndex(id: string, pipeline: ChainableCommander): ChainableCommander;
  protected getAllIndex(id: string, pipeline?: ChainableCommander) {
    const key = this.prefix(["$idx", `${this.collectionName}:${id}`, "*"].join(":"));

    return (pipeline || this.db).keys(key);
  }

  protected getIndexedKey(id: string, propertyKey: string, value: any): string {
    const key = `${this.collectionName}:${id}`;
    return this.prefix(["$idx", key, `${propertyKey}(${value})`].map(String).join(":"));
  }

  protected async getAll(): Promise<Model[]> {
    const keys = await this.db.keys(this.prefix(`${this.collectionName}:*`));
    const pipeline = this.db.pipeline();

    keys.forEach((key) => {
      pipeline.get(key);
    });

    const result = await pipeline.exec();
    return (result || [])
      .map(([, data]) => {
        return typeof data === "string" ? this.deserialize(JSON.parse(data)) : undefined;
      })
      .filter(Boolean);
  }

  protected async findAllBy(props: Partial<Model & any>): Promise<Model[]> {
    const keys = Object.keys(props);
    const foundKeys = await this.findKeys(props);

    if (foundKeys.length < keys.length) {
      return [];
    }

    const map = foundKeys.reduce((map: Map<string, number>, key) => {
      const id = this.extractIdFromIndexedKey(key);
      if (!id) {
        return map;
      }
      const value = map.get(id) || 0;

      return map.set(id, value + 1);
    }, new Map());

    const promises = [...map.entries()].filter(([, num]) => num === keys.length).map(([id]) => this.findById(id));

    const result = await Promise.all(promises);

    return result.filter(Boolean) as Model[];
  }
}
