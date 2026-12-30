import type {Cluster, ClusterNode, ClusterOptions, Redis, RedisOptions} from "ioredis";
import type {Config, FactoryConfig, Store} from "cache-manager";
import ioredis from "ioredis";

export interface RedisClusterConfig {
  nodes: ClusterNode[];
  options?: ClusterOptions;
}

const getVal = (value: unknown) => JSON.stringify(value) || '"undefined"';
const RESET_SCAN_COUNT = 100;
const escapeGlob = (value: string) => value.replace(/([*?[\]\\])/g, "\\$1");

export type IORedisStoreCtrOptions = (RedisOptions | {clusterConfig: RedisClusterConfig}) &
  Config & {redisInstance?: Redis | Cluster; prefix?: string};

export class IORedisStore implements Store {
  public name = "redis";
  /**
   * @deprecated
   */
  public isCacheableValue;
  public isCacheable;
  private redisCache: Redis | Cluster;
  private storeArgs: any;

  constructor(options?: IORedisStoreCtrOptions) {
    options = options || {};

    this.redisCache =
      options.redisInstance ||
      ("clusterConfig" in options
        ? new ioredis.Redis.Cluster(options.clusterConfig.nodes, options.clusterConfig.options)
        : new ioredis.Redis(options));

    this.storeArgs = {
      ...(this.redisCache.options || {}),
      ...options
    };
    this.isCacheable = this.isCacheableValue =
      this.storeArgs.isCacheable || this.storeArgs.isCacheableValue || ((value: any) => value !== undefined && value !== null);
  }

  get client() {
    return this.redisCache;
  }

  getClient() {
    return this.redisCache;
  }

  async set(key: string, value: any, ttl?: number) {
    this.assertCacheable(value);

    ttl = this.getTtl(ttl);

    const val = getVal(value);

    if (ttl) {
      await this.redisCache.setex(key, ttl, val);
      return;
    }

    await this.redisCache.set(key, val);
  }

  async get<T = any>(key: string, options?: any) {
    const val = await this.redisCache.get(key);

    if (val === undefined || val === null) {
      return undefined;
    }

    return JSON.parse(val) as T;
  }

  async del(key: string) {
    await this.redisCache.del(key);
  }

  async mset(args: [string, unknown][], ttl?: number) {
    ttl = this.getTtl(ttl);

    if (ttl) {
      const multi = this.redisCache.multi();

      for (const [key, value] of args) {
        this.assertCacheable(value);

        multi.setex(key, ttl, getVal(value));
      }

      await multi.exec();
    } else
      await this.redisCache.mset(
        args.flatMap(([key, value]) => {
          this.assertCacheable(value);

          return [key, getVal(value)] as [string, string];
        })
      );
  }

  async mget(...args: string[]) {
    const x = await this.redisCache.mget(args);

    return x.map((x) => (x === null || x === undefined ? undefined : (JSON.parse(x) as unknown)));
  }

  async mdel(...args: string[]) {
    await this.redisCache.del(args);
  }

  async reset() {
    const keyPrefix = typeof this.redisCache.options?.keyPrefix === "string" ? this.redisCache.options.keyPrefix : "";
    const prefix = typeof this.storeArgs?.prefix === "string" ? this.storeArgs.prefix : "";
    const matchPrefix = `${keyPrefix}${prefix}`;
    const isCluster = typeof (this.redisCache as any).nodes === "function";
    const clients: any[] = isCluster ? (this.redisCache as any).nodes("master") : [this.redisCache];

    if (!matchPrefix) {
      await Promise.all(clients.map((client) => client.flushdb()));
      return;
    }

    const pattern = `${escapeGlob(matchPrefix)}*`;

    for (const client of clients) {
      let cursor = "0";

      do {
        const [nextCursor, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", RESET_SCAN_COUNT);
        cursor = String(nextCursor);

        if (keys.length) {
          // ioredis scan() returns keys including keyPrefix, while unlink()/del() prepend keyPrefix again
          const normalizedKeys = keyPrefix
            ? keys.map((key: string) => (key.startsWith(keyPrefix) ? key.slice(keyPrefix.length) : key))
            : keys;

          await this.unlinkBatch(client, normalizedKeys, isCluster);
        }
      } while (cursor !== "0");
    }
  }

  private async unlinkBatch(client: any, keys: string[], isCluster: boolean) {
    const removeOne = (key: string) => (typeof client.unlink === "function" ? client.unlink(key) : client.del(key));
    const removeMany = (batch: string[]) => (typeof client.unlink === "function" ? client.unlink(...batch) : client.del(...batch));

    for (let i = 0; i < keys.length; i += RESET_SCAN_COUNT) {
      const batch = keys.slice(i, i + RESET_SCAN_COUNT);

      if (isCluster) {
        // Multi-key UNLINK/DEL rejects keys across hash slots on Redis Cluster with CROSSSLOT
        await Promise.all(batch.map(removeOne));
      } else {
        await removeMany(batch);
      }
    }
  }

  keys(pattern: string = "*") {
    return this.redisCache.keys(pattern);
  }

  ttl(key: string) {
    return this.redisCache.ttl(key);
  }

  private getTtl(ttl?: number) {
    return ttl === undefined ? this.storeArgs.ttl : ttl;
  }

  private assertCacheable(value: any) {
    if (!this.isCacheable(value)) {
      throw new Error(`"${getVal(value)}" is not a cacheable value`);
    }
  }
}

export const ioRedisStore = (config?: FactoryConfig<any>) => new IORedisStore(config);
