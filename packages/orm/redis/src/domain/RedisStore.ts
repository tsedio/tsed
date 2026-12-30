import type {Config, FactoryConfig, Store} from "cache-manager";
import type {RedisClientType, RedisClusterType} from "redis";
import {createClient, createCluster} from "redis";
import type {RedisClusterOptions} from "@redis/client";

export interface RedisClusterConfig {
  nodes: RedisClusterOptions["rootNodes"][];
  options?: Record<string, any>;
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

export type RedisStoreCtrOptions = (Record<string, any> | {clusterConfig: RedisClusterConfig}) &
  Config & {redisInstance?: RedisClientType | RedisClusterType<any, any>; prefix?: string};

export class RedisStore implements Store {
  public name = "redis";
  /**
   * @deprecated
   */
  public isCacheableValue;
  public isCacheable;
  private redisCache: RedisClientType | RedisClusterType<any, any>;
  private storeArgs: any;
  private connectPromise?: Promise<unknown>;

  constructor(options?: RedisStoreCtrOptions) {
    options = options || {};

    if (options.redisInstance) {
      this.redisCache = options.redisInstance;
    } else {
      this.redisCache =
        "clusterConfig" in options
          ? (createCluster({rootNodes: options.clusterConfig.nodes, ...(options.clusterConfig.options || {})}) as any)
          : (createClient(options as any) as any);
      const connectResult = (this.redisCache as any).connect?.();

      if (connectResult && typeof connectResult.then === "function") {
        this.connectPromise = connectResult;
        connectResult.catch(() => undefined);
      }
    }

    this.storeArgs = options;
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
      if ((this.redisCache as any).setEx) {
        await (this.redisCache as any).setEx(formattedKey, ttl, val);
      } else {
        await (this.redisCache as any).set(formattedKey, val, {EX: ttl});
      }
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

        const formattedKey = this.formatKey(key);

        if (multi.setEx) {
          multi.setEx(formattedKey, ttl, getVal(value));
        } else {
          multi.set(formattedKey, getVal(value), {EX: ttl});
        }
      }

      await multi.exec();
    } else
      await (this.redisCache as any).mSet(
        args.reduce(
          (acc, [key, value]) => {
            this.assertCacheable(value);
            acc[this.formatKey(key)] = getVal(value);
            return acc;
          },
          {} as Record<string, string>
        )
      );
  }

  async mget(...args: string[]) {
    const x = await (this.redisCache as any).mGet(args.map((key) => this.formatKey(key)));

    return x.map((x: any) => (x === null || x === undefined ? undefined : (JSON.parse(x) as unknown)));
  }

  async mdel(...args: string[]) {
    await (this.redisCache as any).del(...(args.map((key) => this.formatKey(key)) as any[]));
  }

  async reset() {
    const redisCache = this.redisCache as any;

    if (this.connectPromise) {
      if (redisCache.isReady) {
        this.connectPromise = undefined;
      } else {
        try {
          await this.connectPromise;
          this.connectPromise = undefined;
        } catch (error) {
          if (redisCache.isReady || redisCache.isOpen) {
            this.connectPromise = undefined;
          } else {
            throw error;
          }
        }
      }
    }

    const prefix = this.getKeyPrefix();
    const isCluster = Array.isArray(redisCache.masters) && typeof redisCache.nodeClient === "function";

    if (isCluster && !redisCache.masters.length) {
      throw new Error("Cannot reset the Redis cluster: no master nodes are available");
    }

    const clients: any[] = isCluster
      ? await Promise.all(redisCache.masters.map((master: any) => redisCache.nodeClient(master)))
      : [redisCache];

    if (!prefix) {
      await Promise.all(clients.map((client) => client.flushDb()));
      return;
    }

    const pattern = `${escapeGlob(prefix)}*`;

    for (const client of clients) {
      let cursor: string | number = "0";

      do {
        const result: {cursor: string | number; keys: string[]} = await client.scan(cursor, {
          MATCH: pattern,
          COUNT: RESET_SCAN_COUNT
        });
        cursor = result.cursor;

        if (result.keys.length) {
          await this.unlinkBatch(client, result.keys, isCluster);
        }
      } while (String(cursor) !== "0");
    }
  }

  private async unlinkBatch(client: any, keys: string[], isCluster: boolean) {
    const removeOne = (key: string) => (typeof client.unlink === "function" ? client.unlink(key) : client.del(key));
    const removeMany = (batch: string[]) => (typeof client.unlink === "function" ? client.unlink(batch) : client.del(...batch));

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

export const redisStore = (config?: FactoryConfig<any>) => new RedisStore(config);
