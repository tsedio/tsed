import type {Cache, CachingConfig, MultiCache} from "cache-manager";
import {JsonDeserializerOptions, deserialize, serialize} from "@tsed/json-mapper";
import {ProviderScope, ProviderType, constant, injectable, logger} from "@tsed/di";
import {Type, isClass, isFunction, isString} from "@tsed/core";
import {$asyncEmit} from "@tsed/hooks";
import {AsyncLocalStorage} from "node:async_hooks";
import {PlatformCacheSettings} from "../interfaces/interfaces.js";
import {PlatformCachedObject} from "../interfaces/PlatformCachedObject.js";
import {getPrefix} from "../utils/getPrefix.js";

// each arg is JSON-encoded so ("a:b", "c") and ("a", "b:c") don't collide.
// Values JSON can't represent get a form that is not valid JSON, so they can't match any other arg.
// JSON.stringify throws on a bigint: a nested one is written as {"$bigint": "<value>"} so it stays apart from numbers and strings
const nestedBigintReplacer = (_key: string, value: any) => (typeof value === "bigint" ? {$bigint: String(value)} : value);

const encodeKeyArg = (arg: any): string => {
  if (arg === undefined || (typeof arg === "number" && !Number.isFinite(arg))) {
    return String(arg); // undefined, NaN, Infinity, -Infinity
  }

  if (typeof arg === "function") {
    return `fn:${arg.toString()}`;
  }

  // top-level only: a Date nested in an object or array is still encoded as its ISO string
  if (arg instanceof Date) {
    return `date:${Number.isNaN(arg.getTime()) ? "invalid" : arg.toISOString()}`;
  }

  if (typeof arg === "bigint") {
    return `bigint:${arg}`;
  }

  return JSON.stringify(isClass(arg) ? serialize(arg) : arg, nestedBigintReplacer);
};

const defaultKeyResolver = (args: any[]) => args.map(encodeKeyArg).join(":");

export type CacheManager = Cache | MultiCache;
export type Ttl = number | ((result: any) => number);

const storage: AsyncLocalStorage<{forceRefresh: boolean}> = new AsyncLocalStorage();

const escapeMicromatch = (value: string) => value.replace(/([*?[\]{}()!+\\@])/g, "\\$1");

/**
 * @platform
 */
export class PlatformCache {
  #cache: CacheManager | undefined;

  get cache() {
    return this.#cache;
  }

  async $onInit() {
    const settings = constant<PlatformCacheSettings>("cache");

    if (settings) {
      this.#cache = await this.createCacheManager(settings);

      await $asyncEmit("$onCreateCacheManager", [this.#cache]);
    }
  }

  getKeysOf(target: Type<any>, propertyKey: string | symbol) {
    return this.keys(this.buildEntryPattern(target, propertyKey));
  }

  /**
   * Returns the global cache key prefix from settings (`cache.prefix`).
   */
  cachePrefix() {
    return constant<string>("cache.prefix", "");
  }

  /**
   * Builds the stable namespace segments used by cached entries for a method.
   * The namespace combines the global cache prefix (if configured) and the method prefix.
   */
  buildNamespace(target: Type<any>, propertyKey: string | symbol) {
    return [this.cachePrefix(), ...getPrefix(target, propertyKey)].filter(Boolean);
  }

  /**
   * Builds the final cache key for a method call.
   */
  buildEntryKey(target: Type<any>, propertyKey: string | symbol, keyArgs: string) {
    return [...this.buildNamespace(target, propertyKey), keyArgs].join(":");
  }

  /**
   * Builds a key pattern scoped to a cached method namespace.
   * Useful for listing/invalidation of keys produced by the same cached method.
   */
  buildEntryPattern(target: Type<any>, propertyKey: string | symbol, suffix = "*") {
    return [...this.buildNamespace(target, propertyKey), suffix].join(":");
  }

  /**
   * Builds internal keys used by cache housekeeping features
   * (refresh queue and refresh cooldown markers).
   */
  buildInternalKey(namespace: "queue" | "refresh-cooldown", key: string) {
    return `$$${namespace}:${key}`;
  }

  disabled(): boolean {
    return !constant<PlatformCacheSettings>("cache");
  }

  defaultKeyResolver() {
    return constant<(args: any[], ctx?: any) => string>("cache.keyResolver", defaultKeyResolver);
  }

  defaultTtl() {
    return constant<Ttl>("cache.ttl");
  }

  calculateTTL(result?: any, currentTtl?: Ttl): number | undefined {
    const ttl = currentTtl === undefined ? this.defaultTtl() : currentTtl;

    return isFunction(ttl) ? ttl(result) : ttl;
  }

  ttl(key: string) {
    if (this.cache && "store" in this.cache && isFunction(this.cache.store.ttl)) {
      return this.cache.store.ttl(key);
    }

    return Promise.resolve();
  }

  wrap<T>(key: string, fetch: () => Promise<T>, ttl?: number): Promise<T> {
    if (!this.cache) {
      return fetch();
    }

    return this.cache?.wrap<T>(key, fetch, ttl);
  }

  async get<T>(key: string, options: JsonDeserializerOptions = {}): Promise<T | undefined> {
    return deserialize(await this.cache?.get<T>(key), options);
  }

  /**
   * Store a value. `ttl` is read by the store (milliseconds for the `memory` store). Use `null` or `0` to disable the expiration.
   */
  async set<T>(key: string, value: any, options?: CachingConfig<T> | {ttl?: number | null}): Promise<T | undefined> {
    const ttl = options?.ttl;
    // cache-manager stores replace a null ttl by the default ttl: 0 is the value that disables the expiration
    await this.cache?.set(key, value, ttl === null ? 0 : ttl);
    return;
  }

  async getCachedObject(key: string) {
    try {
      return await this.get<PlatformCachedObject>(key);
    } catch (er: any) {
      logger().error({
        event: "CACHE_ERROR",
        method: "getCachedObject",
        error_name: er.name,
        error_message: er.message,
        error_stack: er.stack
      });
    }
  }

  async setCachedObject(key: string, data: any, opts: {ttl?: number} & Record<string, any>) {
    try {
      const {ttl, ...rest} = opts;

      await this.set<PlatformCachedObject>(
        key,
        {
          ...rest,
          ...(ttl !== undefined && {ttl}),
          data: JSON.stringify(data)
        },
        ttl !== undefined ? {ttl} : undefined
      );
    } catch (er) {
      logger().error({
        event: "CACHE_ERROR",
        method: "setCachedObject",
        error_name: (er as Error).name,
        error_message: (er as Error).message,
        error_stack: (er as Error).stack
      });
    }
  }

  async del(key: string): Promise<void> {
    await this.cache?.del(key);
  }

  async reset(): Promise<void> {
    // @ts-ignore
    await this.cache?.reset();
  }

  keys(...args: any[]): Promise<string[]> {
    if (this.cache && "store" in this.cache && this.cache.store.keys) {
      return this.cache.store.keys(...args);
    }

    return Promise.resolve([]);
  }

  async deleteKeys(patterns: string): Promise<string[]> {
    const keys = await this.keys(patterns);

    await Promise.all(keys.map((key: string) => this.del(key)));

    return keys;
  }

  /**
   * Use micromatch instead native patterns. Use this method if the native store method doesn't support glob patterns
   * @param patterns
   */
  async getMatchingKeys(patterns: string): Promise<string[]> {
    const [keys, {default: micromatch}] = await Promise.all([this.keys(), import("micromatch")]);
    const rawPrefix = this.cachePrefix();
    const prefix = rawPrefix ? (rawPrefix.endsWith(":") ? rawPrefix : `${rawPrefix}:`) : "";
    const matchPatterns = prefix && !patterns.startsWith(prefix) ? [patterns, `${escapeMicromatch(prefix)}${patterns}`] : patterns;

    return micromatch(keys, matchPatterns);
  }

  async deleteMatchingKeys(patterns: string): Promise<string[]> {
    const keys = await this.getMatchingKeys(patterns);

    await Promise.all(keys.map((key: string) => this.del(key)));

    return keys;
  }

  refresh(callback: () => Promise<any> | any) {
    return storage.run({forceRefresh: true}, callback);
  }

  isForceRefresh() {
    return !!storage.getStore()?.forceRefresh;
  }

  protected async createCacheManager(settings: PlatformCacheSettings) {
    const {caches, store = "memory", ttl, ...props} = settings;

    const {multiCaching, caching} = await import("cache-manager");

    return caches?.length
      ? multiCaching(caches)
      : caching(this.mapStore(store), {
          ...props,
          ttl
        });
  }

  private mapStore(store: "memory" | Function | {create: Function}): any {
    if (!isString(store) && "create" in store) {
      return store.create;
    }

    return store;
  }
}

injectable(PlatformCache).type(ProviderType.MODULE).scope(ProviderScope.SINGLETON);
