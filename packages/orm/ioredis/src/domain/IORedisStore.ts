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
const normalizePrefix = (value: unknown): string => {
  if (typeof value !== "string" || !value) {
    return "";
  }

  return value.endsWith(":") ? value : `${value}:`;
};

const waitForClusterReady = (cluster: any): Promise<void> => {
  if (!cluster.status || cluster.status === "ready") {
    return Promise.resolve();
  }

  if (cluster.status === "wait") {
    return cluster.connect();
  }

  if (cluster.status === "close" || cluster.status === "end") {
    return Promise.reject(new Error(`Redis cluster is ${cluster.status}`));
  }

  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      cluster.removeListener?.("ready", onReady);
      cluster.removeListener?.("close", onClose);
      cluster.removeListener?.("end", onClose);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onClose = () => {
      cleanup();
      reject(new Error("Redis cluster closed before it became ready"));
    };

    cluster.on("ready", onReady);
    cluster.on("close", onClose);
    cluster.on("end", onClose);
  });
};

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
    const formattedKey = this.formatKey(key);

    if (ttl) {
      await this.redisCache.setex(formattedKey, ttl, val);
      return;
    }

    await this.redisCache.set(formattedKey, val);
  }

  async get<T = any>(key: string, options?: any) {
    const val = await this.redisCache.get(this.formatKey(key));

    if (val === undefined || val === null) {
      return undefined;
    }

    return JSON.parse(val) as T;
  }

  async del(key: string) {
    await this.redisCache.del(this.formatKey(key));
  }

  async mset(args: [string, unknown][], ttl?: number) {
    ttl = this.getTtl(ttl);

    if (ttl) {
      const multi = this.redisCache.multi();

      for (const [key, value] of args) {
        this.assertCacheable(value);

        multi.setex(this.formatKey(key), ttl, getVal(value));
      }

      await multi.exec();
    } else
      await this.redisCache.mset(
        args.flatMap(([key, value]) => {
          this.assertCacheable(value);

          return [this.formatKey(key), getVal(value)] as [string, string];
        })
      );
  }

  async mget(...args: string[]) {
    const x = await this.redisCache.mget(args.map((key) => this.formatKey(key)));

    return x.map((x) => (x === null || x === undefined ? undefined : (JSON.parse(x) as unknown)));
  }

  async mdel(...args: string[]) {
    await this.redisCache.del(args.map((key) => this.formatKey(key)));
  }

  async reset() {
    const clusterKeyPrefix = typeof this.redisCache.options?.keyPrefix === "string" ? this.redisCache.options.keyPrefix : "";
    const prefix = this.getKeyPrefix();
    const isCluster = typeof (this.redisCache as any).nodes === "function";

    if (isCluster) {
      await waitForClusterReady(this.redisCache);
    }

    const clients: any[] = isCluster ? (this.redisCache as any).nodes("master") : [this.redisCache];

    if (isCluster && !clients.length) {
      throw new Error("Cannot reset the Redis cluster: no master nodes are available");
    }

    for (const client of clients) {
      const clientKeyPrefix = typeof client.options?.keyPrefix === "string" ? client.options.keyPrefix : "";
      const effectiveKeyPrefix = clusterKeyPrefix || clientKeyPrefix;
      const matchPrefix = `${effectiveKeyPrefix}${prefix}`;

      if (!matchPrefix) {
        await client.flushdb();
        continue;
      }

      const useClusterDeleter = isCluster && Boolean(clientKeyPrefix) && clientKeyPrefix !== effectiveKeyPrefix;
      const deleter = useClusterDeleter ? this.redisCache : client;
      const stripPrefix = useClusterDeleter ? clusterKeyPrefix : clientKeyPrefix;
      const pattern = `${escapeGlob(matchPrefix)}*`;
      let cursor = "0";

      do {
        const [nextCursor, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", RESET_SCAN_COUNT);
        cursor = String(nextCursor);

        if (keys.length) {
          // Strip only the keyPrefix that the deleting client itself prepends on unlink()/del()
          const normalizedKeys = stripPrefix
            ? keys.map((key: string) => (key.startsWith(stripPrefix) ? key.slice(stripPrefix.length) : key))
            : keys;

          await this.unlinkBatch(deleter, normalizedKeys, isCluster);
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
    return this.redisCache.keys(this.formatPattern(pattern));
  }

  ttl(key: string) {
    return this.redisCache.ttl(this.formatKey(key));
  }

  private getKeyPrefix() {
    return normalizePrefix(this.storeArgs?.prefix);
  }

  private formatKey(key: string) {
    const prefix = this.getKeyPrefix();

    if (!prefix || key.startsWith(prefix)) {
      return key;
    }

    return `${prefix}${key}`;
  }

  private formatPattern(pattern: string) {
    const prefix = this.getKeyPrefix();

    if (!prefix) {
      return pattern;
    }

    const escapedPrefix = escapeGlob(prefix);

    if (pattern.startsWith(prefix)) {
      return `${escapedPrefix}${pattern.slice(prefix.length)}`;
    }

    return `${escapedPrefix}${pattern}`;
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
