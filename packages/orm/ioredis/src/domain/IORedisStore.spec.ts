import {type Cache, caching} from "cache-manager";
import {IORedisStore, ioRedisStore} from "./IORedisStore.js";
import {Hooks} from "@tsed/hooks";
import {Redis} from "ioredis";
import {catchAsyncError} from "@tsed/core";

vi.mock("ioredis", () => {
  class Redis {
    static Cluster = class {
      hooks = new Hooks();
      connector: any = {};

      constructor(protected options: any = {}) {
        this.connector.options = options;
        setTimeout(() => {
          this.hooks.emit("ready");
        }, 10);
      }

      once(...args: any[]) {
        (this.hooks.on as any)(...args);
        return this;
      }

      disconnect() {
        return undefined;
      }
    };

    hooks = new Hooks();
    cache = new Map();
    connector: any = {};

    constructor(protected options: any = {}) {
      this.connector.options = options;
      setTimeout(() => {
        this.hooks.emit("ready");
      }, 10);
    }

    once(...args: any[]) {
      (this.hooks.on as any)(...args);
      return this;
    }

    async del(...keys: (string | string[])[]) {
      const flat = keys.flat();
      const kp = this.options?.keyPrefix || "";
      await Promise.all(flat.map((key) => this.cache.delete(`${kp}${key}`)));
    }

    async unlink(...keys: (string | string[])[]) {
      return this.del(...keys);
    }

    async scan(cursor: string | number, _matchToken: string, pattern: string, _countToken?: string, count?: number) {
      const escaped = pattern
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".");
      const regex = new RegExp(`^${escaped}$`);
      const allKeys = [...this.cache.keys()].filter((k) => regex.test(k));
      const start = Number(cursor) || 0;
      const pageSize = typeof count === "number" && count > 0 ? count : allKeys.length || 1;
      const page = allKeys.slice(start, start + pageSize);
      const next = start + pageSize < allKeys.length ? String(start + pageSize) : "0";
      return [next, page] as [string, string[]];
    }

    mdel(keys: string[]) {
      return Promise.resolve();
    }

    flushdb() {
      this.cache.clear();
      return Promise.resolve("OK");
    }

    flushall() {
      this.cache.clear();
      return Promise.resolve("OK");
    }

    reset() {
      return Promise.resolve();
    }

    setex(key: string, ttl: any, value: any) {
      const kp = this.options?.keyPrefix || "";
      this.cache.set(`${kp}${key}`, {value, ttl});
      return Promise.resolve("OK");
    }

    set(key: string, value: any) {
      const kp = this.options?.keyPrefix || "";
      this.cache.set(`${kp}${key}`, {value, ttl: -1});
      return Promise.resolve("OK");
    }

    get(key: string) {
      const kp = this.options?.keyPrefix || "";
      const cached = this.cache.get(`${kp}${key}`);

      if (!cached) {
        throw new Error("missing key");
      }
      return Promise.resolve(cached.value);
    }

    mget(keys: string[]) {
      return Promise.resolve(keys.map((key) => this.cache.get(key)?.value));
    }

    mset(keys: [string, unknown][]) {
      return Promise.resolve(keys.map(([key, value]) => this.cache.set(key, value)));
    }

    multi() {
      return this;
    }

    exec() {}

    ttl(key: string) {
      const cached = this.cache.get(key);
      return Promise.resolve(cached?.ttl || -1);
    }

    end() {
      return Promise.resolve(this);
    }

    keys() {
      return [...this.cache.keys()];
    }

    disconnect() {
      return undefined;
    }
  }

  return {
    default: {Redis},
    Redis
  };
});

let redisCache: Cache<IORedisStore>;
let customRedisCache: Cache<IORedisStore>;

const config = {
  host: "127.0.0.1",
  port: 6379,
  password: null,
  db: 0,
  ttl: 5
};

describe("RedisStore", () => {
  beforeEach(async () => {
    redisCache = await caching(ioRedisStore, {
      host: config.host,
      port: config.port,
      password: config.password,
      db: config.db,
      ttl: config.ttl
    });

    customRedisCache = await caching(ioRedisStore, {
      host: config.host,
      port: config.port,
      password: config.password,
      db: config.db,
      ttl: config.ttl,
      isCacheableValue: (val?: any) => {
        if (val === undefined) {
          // allow undefined
          return true;
        } else if (val === "FooBarString") {
          // disallow FooBarString
          return false;
        }
        return redisCache.store.isCacheableValue(val);
      }
    });

    return new Promise((resolve) => {
      redisCache.store.client.once("ready", () => {
        redisCache.reset().then(resolve);
      });
    });
  });
  afterEach(async () => {
    await redisCache.store.client.disconnect(true);
  });
  describe("initialization", () => {
    it("should create a store with password instead of auth_pass (auth_pass is deprecated for redis > 2.5)", async () => {
      const redisPwdCache = await caching(ioRedisStore, {
        host: config.host,
        port: config.port,
        password: config.password,
        db: config.db,
        ttl: config.ttl
      });

      expect((redisPwdCache.store as any).getClient().options.password).toEqual(config.password);
    });
    it("should create redis store", () => {
      const redisStore = new IORedisStore({
        host: config.host,
        port: config.port,
        db: config.db,
        ttl: config.ttl
      });

      expect(redisStore.getClient()).toBeInstanceOf(Redis);
    });

    it("should create a store clusterConfig", () => {
      caching(ioRedisStore, {
        clusterConfig: {
          nodes: [],
          config: {}
        },
        ttl: config.ttl
      });
    });
  });
  describe("mset", () => {
    beforeEach(() => {
      vi.spyOn(redisCache.store.client, "setex");
      vi.spyOn(redisCache.store.client, "mset");
    });
    afterEach(() => {
      vi.resetAllMocks();
    });
    it("should return a promise", () => {
      expect(redisCache.set("foo", "bar")).toBeInstanceOf(Promise);
    });

    it("should set multiple value with ttl using multi transaction", async () => {
      const result = await redisCache.store.mset([["foo", "bar"]]);
      expect(result).toEqual(undefined);

      expect(redisCache.store.client.setex).toHaveBeenCalledWith("foo", 5, '"bar"');
    });

    it("should set multiple value with ttl  using .set()", async () => {
      (redisCache.store as any).storeArgs.ttl = undefined;

      const result2 = await redisCache.store.mset([["foo", "bar"]]);

      expect(result2).toEqual(undefined);
      expect(redisCache.store.client.mset).toHaveBeenCalledWith(["foo", '"bar"']);
    });

    it("should set multiple value with ttl", async () => {
      const result = await redisCache.store.mset([["foo", "bar"]], 300);
      expect(result).toEqual(undefined);
      expect(redisCache.store.client.setex).toHaveBeenCalledWith("foo", 300, '"bar"');
    });

    it("should use the same ttl unit for set() and mset()", async () => {
      await redisCache.set("foo", "bar", 60);
      await redisCache.store.mset([["foo2", "bar"]], 60);

      expect(redisCache.store.client.setex).toHaveBeenCalledWith("foo", 60, '"bar"');
      expect(redisCache.store.client.setex).toHaveBeenCalledWith("foo2", 60, '"bar"');
    });
  });

  describe("set", () => {
    it("should return a promise", () => {
      expect(redisCache.set("foo", "bar")).toBeInstanceOf(Promise);
    });

    it("should resolve promise on success (setex)", async () => {
      const result = await redisCache.set("foo", "bar");
      expect(result).toEqual(undefined);
    });

    it("should resolve promise on success", async () => {
      const result = await redisCache.set("foo", "bar");
      expect(result).toEqual(undefined);
    });

    it("should reject promise on error", async () => {
      const error = await catchAsyncError(() => redisCache.set("foo", null));
      expect(!!error).toEqual(true);
    });

    it("should not be able to store a null value (not cacheable)", async () => {
      const error = await catchAsyncError(() => redisCache.set("foo2", null));

      expect(error?.message).toEqual('"null" is not a cacheable value');
    });

    it("should store a value without callback", async () => {
      await redisCache.set("foo", "baz");

      const value = await redisCache.get("foo");
      expect(value).toEqual("baz");
    });

    it("should not store an invalid value", async () => {
      const err = await catchAsyncError(() => redisCache.set("foo1", undefined));
      expect(err?.message).toEqual('""undefined"" is not a cacheable value');
    });

    it("should store an undefined value if permitted by isCacheableValue", async () => {
      expect(customRedisCache.store.isCacheable(undefined)).toBe(true);

      await customRedisCache.set("foo3", undefined);

      const data = await customRedisCache.get("foo3");
      expect(data).toEqual("undefined");
    });

    it("should not store a value disallowed by isCacheableValue", async () => {
      expect(customRedisCache.store.isCacheable("FooBarString")).toBe(false);

      const err = await catchAsyncError(() => customRedisCache.set("foobar", "FooBarString"));

      expect(err?.message).toEqual('""FooBarString"" is not a cacheable value');
    });
  });

  describe("get", () => {
    it("should resolve promise on success", async () => {
      await redisCache.set("foo", "bar");
      const result = await redisCache.get("foo");
      expect(result).toEqual("bar");
    });
    it("should reject promise on error", async () => {
      const error = await catchAsyncError(() => redisCache.get("foo2"));
      expect(!!error).toEqual(true);
    });
    it("should retrieve a value for a given key", async () => {
      const value = "bar";
      await redisCache.set("foo", value);
      const result = await redisCache.get("foo");
      expect(result).toEqual(value);
    });
    it("should retrieve a value for a given key if options provided", async () => {
      const value = "bar";

      await redisCache.set("foo", value);
      const result = await redisCache.get("foo");
      expect(result).toEqual(value);
    });
  });

  describe("mget", () => {
    it("should resolve promise on success", async () => {
      await redisCache.set("foo", "bar");
      const result = await redisCache.store.mget("foo");
      expect(result).toEqual(["bar"]);
    });
  });

  describe("del", () => {
    it("should delete a value for a given key", async () => {
      await redisCache.set("foo", "bar");
      await redisCache.del("foo");
    });
  });

  describe("mdel", () => {
    it("should delete a value for a given key", async () => {
      await redisCache.set("foo", "bar");
      await redisCache.store.mdel("foo");
      const result = await catchAsyncError(() => redisCache.get("foo"));
      expect(result?.message).toEqual("missing key");
    });
  });

  describe("reset", () => {
    it("should flush only the current db (not flushall) when no prefix is configured", async () => {
      const flushdbSpy = vi.spyOn(redisCache.store.client, "flushdb");
      const flushallSpy = vi.spyOn(redisCache.store.client, "flushall");

      await redisCache.set("foo", "bar");
      await redisCache.reset();

      expect(flushdbSpy).toHaveBeenCalledTimes(1);
      expect(flushallSpy).not.toHaveBeenCalled();
    });

    it("should scan and unlink only prefixed cache keys on a shared redisInstance without wiping non-cache keys", async () => {
      const sharedClient = new Redis({host: "127.0.0.1", port: 6379});
      const flushallSpy = vi.spyOn(sharedClient, "flushall");
      const flushdbSpy = vi.spyOn(sharedClient, "flushdb");
      const scanSpy = vi.spyOn(sharedClient, "scan");
      const unlinkSpy = vi.spyOn(sharedClient, "unlink");

      const store = new IORedisStore({
        redisInstance: sharedClient,
        prefix: "cache:",
        ttl: 60
      });

      await sharedClient.set("session:123", '"keep-session"');
      await sharedClient.set("oidc:token", '"keep-oidc"');
      await store.set("cache:item1", "v1");
      await store.set("cache:item2", "v2");

      await store.reset();

      expect(flushallSpy).not.toHaveBeenCalled();
      expect(flushdbSpy).not.toHaveBeenCalled();
      expect(scanSpy).toHaveBeenCalledWith("0", "MATCH", "cache:*", "COUNT", 100);
      expect(unlinkSpy).toHaveBeenCalledWith("cache:item1", "cache:item2");
      expect(await sharedClient.get("session:123")).toEqual('"keep-session"');
      expect(await sharedClient.get("oidc:token")).toEqual('"keep-oidc"');
      expect(await catchAsyncError(() => store.get("cache:item1"))).toBeDefined();
      expect(await catchAsyncError(() => store.get("cache:item2"))).toBeDefined();
    });

    it("should strip ioredis keyPrefix before unlinking scanned keys so prefixed keys are actually removed", async () => {
      const client = new Redis({host: "127.0.0.1", port: 6379, keyPrefix: "app:"});
      const unlinkSpy = vi.spyOn(client, "unlink");
      const store = new IORedisStore({redisInstance: client});

      // Write a non-prefixed key directly into the backing map to simulate another tenant on the same Redis server
      (client as any).cache.set("other:key", {value: '"keep"', ttl: -1});
      await store.set("k1", "v1");
      await store.set("k2", "v2");

      await store.reset();

      expect(unlinkSpy).toHaveBeenCalledWith("k1", "k2");
      expect((client as any).cache.has("app:k1")).toBe(false);
      expect((client as any).cache.has("app:k2")).toBe(false);
      expect((client as any).cache.get("other:key")?.value).toEqual('"keep"');
    });

    it("should scan each master node and unlink keys individually on a cluster to avoid CROSSSLOT errors", async () => {
      const makeMaster = (initial: [string, string][]) => {
        const map = new Map(initial);
        return {
          map,
          scan: vi.fn(async (_cursor: string, _m: string, pattern: string) => {
            const prefix = pattern.replace(/\*$/, "");
            return ["0", [...map.keys()].filter((k) => k.startsWith(prefix))] as [string, string[]];
          }),
          unlink: vi.fn(async (...keys: string[]) => {
            if (keys.length > 1) {
              throw new Error("CROSSSLOT Keys in request don't hash to the same slot");
            }
            keys.forEach((k) => map.delete(k));
            return keys.length;
          })
        };
      };

      const m1 = makeMaster([
        ["cache:a", '"1"'],
        ["cache:b", '"2"'],
        ["session:1", '"keep"']
      ]);
      const m2 = makeMaster([
        ["cache:c", '"3"'],
        ["bull:job", '"keep2"']
      ]);
      const cluster = {
        options: {},
        nodes: vi.fn(() => [m1, m2])
      };

      const store = new IORedisStore({
        redisInstance: cluster as any,
        prefix: "cache:"
      });

      await store.reset();

      expect(cluster.nodes).toHaveBeenCalledWith("master");
      expect([...m1.map.keys()]).toEqual(["session:1"]);
      expect([...m2.map.keys()]).toEqual(["bull:job"]);
    });

    it("should escape glob characters in prefix, paginate multi-cursor scans, and fall back to del when unlink is unavailable", async () => {
      const pages: [string, string[]][] = [
        ["1", ["v1[prod]:a"]],
        ["0", ["v1[prod]:b"]]
      ];
      const del = vi.fn(async () => 1);
      const scan = vi.fn(async () => pages.shift()!);
      const client = {
        options: {},
        scan,
        del
      };

      const store = new IORedisStore({
        redisInstance: client as any,
        prefix: "v1[prod]:"
      });

      await store.reset();

      expect(scan).toHaveBeenNthCalledWith(1, "0", "MATCH", "v1\\[prod\\]:*", "COUNT", 100);
      expect(scan).toHaveBeenNthCalledWith(2, "1", "MATCH", "v1\\[prod\\]:*", "COUNT", 100);
      expect(del).toHaveBeenNthCalledWith(1, "v1[prod]:a");
      expect(del).toHaveBeenNthCalledWith(2, "v1[prod]:b");
    });

    it("should apply store prefix consistently across set/get/del/reset without double-prefixing PlatformCache keys", async () => {
      const sharedClient = new Redis({host: "127.0.0.1", port: 6379});
      const store = new IORedisStore({
        redisInstance: sharedClient,
        prefix: "myPrefix",
        ttl: 60
      });

      await sharedClient.set("session:123", '"keep-session"');
      await sharedClient.set("myPrefixOther:1", '"keep-sibling-prefix"');
      await store.set("item", "direct-val");
      await store.set("myPrefix:MyService:get:1", "pc-val");

      expect(await sharedClient.get("myPrefix:item")).toEqual('"direct-val"');
      expect(await sharedClient.get("myPrefix:MyService:get:1")).toEqual('"pc-val"');
      expect(await store.get("item")).toEqual("direct-val");
      expect(await store.get("myPrefix:MyService:get:1")).toEqual("pc-val");

      await store.reset();

      expect(await catchAsyncError(() => store.get("item"))).toBeDefined();
      expect(await catchAsyncError(() => store.get("myPrefix:MyService:get:1"))).toBeDefined();
      expect(await sharedClient.get("session:123")).toEqual('"keep-session"');
      expect(await sharedClient.get("myPrefixOther:1")).toEqual('"keep-sibling-prefix"');
    });

    it("should normalize cluster unlink keys using each master node client keyPrefix rather than top-level cluster keyPrefix", async () => {
      const map = new Map<string, string>([
        ["app:{same}:item", '"cached"'],
        ["{same}:item", '"unrelated"']
      ]);
      const masterNode = {
        options: {},
        scan: vi.fn(async () => ["0", ["app:{same}:item"]] as [string, string[]]),
        unlink: vi.fn(async (key: string) => {
          map.delete(key);
          return 1;
        })
      };
      const cluster = {
        status: "ready",
        options: {keyPrefix: "app:"},
        nodes: vi.fn(() => [masterNode])
      };

      const store = new IORedisStore({redisInstance: cluster as any});
      await store.reset();

      expect(masterNode.unlink).toHaveBeenCalledWith("app:{same}:item");
      expect(map.has("app:{same}:item")).toBe(false);
      expect(map.get("{same}:item")).toEqual('"unrelated"');
    });

    it("should match cluster write keyPrefix and delete via cluster client when master keyPrefix differs", async () => {
      const appMap = new Map<string, string>([
        ["app:cache:item", '"delete-me"'],
        ["node:cache:other", '"keep-node"']
      ]);
      const masterNode = {
        options: {keyPrefix: "node:"},
        scan: vi.fn(async (_cursor: string, _m: string, pattern: string) => {
          const p = pattern.replace(/\*$/, "");
          return ["0", [...appMap.keys()].filter((k) => k.startsWith(p))] as [string, string[]];
        }),
        unlink: vi.fn(async (key: string) => {
          appMap.delete(`node:${key}`);
          return 1;
        })
      };
      const cluster = {
        status: "ready",
        options: {keyPrefix: "app:"},
        nodes: vi.fn(() => [masterNode]),
        unlink: vi.fn(async (key: string) => {
          appMap.delete(`app:${key}`);
          return 1;
        })
      };

      const store = new IORedisStore({redisInstance: cluster as any, prefix: "cache:"});
      await store.reset();

      expect(cluster.unlink).toHaveBeenCalledWith("cache:item");
      expect(masterNode.unlink).not.toHaveBeenCalled();
      expect(appMap.has("app:cache:item")).toBe(false);
      expect(appMap.get("node:cache:other")).toEqual('"keep-node"');
    });

    it("should escape glob metacharacters in store prefix when listing keys()", async () => {
      const keysSpy = vi.fn(async () => ["v1[prod]:item"]);
      const client = {
        options: {},
        keys: keysSpy
      };
      const store = new IORedisStore({redisInstance: client as any, prefix: "v1[prod]"});

      await store.keys();
      await store.keys("v1[prod]:item*");

      expect(keysSpy).toHaveBeenNthCalledWith(1, "v1\\[prod\\]:*");
      expect(keysSpy).toHaveBeenNthCalledWith(2, "v1\\[prod\\]:item*");
    });

    it("should wait for cluster readiness before collecting masters and throw if no masters exist", async () => {
      const listeners: Record<string, (() => void)[]> = {};
      const m1 = {
        options: {},
        flushdb: vi.fn(async () => "OK")
      };
      let masters: any[] = [];
      const connectingCluster: any = {
        status: "connecting",
        options: {},
        on: vi.fn((event: string, fn: () => void) => {
          listeners[event] = listeners[event] || [];
          listeners[event].push(fn);
        }),
        removeListener: vi.fn((event: string, fn: () => void) => {
          listeners[event] = (listeners[event] || []).filter((f) => f !== fn);
        }),
        nodes: vi.fn(() => masters)
      };

      const store = new IORedisStore({redisInstance: connectingCluster});
      const resetPromise = store.reset();

      masters = [m1];
      connectingCluster.status = "ready";
      listeners.ready.forEach((fn) => fn());

      await resetPromise;
      expect(m1.flushdb).toHaveBeenCalledTimes(1);

      const emptyCluster = {
        status: "ready",
        options: {},
        nodes: vi.fn(() => [])
      };
      const emptyStore = new IORedisStore({redisInstance: emptyCluster as any});
      const err = await catchAsyncError(() => emptyStore.reset());
      expect(err?.message).toEqual("Cannot reset the Redis cluster: no master nodes are available");
    });
  });

  describe("ttl", () => {
    it("should retrieve ttl for a given key", async () => {
      await redisCache.set("foo", "bar", 5);
      const ttl = await redisCache.store.ttl("foo");

      expect(ttl).toEqual(config.ttl);
    });
  });

  describe("keys", () => {
    it("should resolve promise on success", async () => {
      await redisCache.set("foo", "bar");
      const keys = await redisCache.store.keys("f*");
      expect(keys).toEqual(["foo"]);
    });

    it("should return an array of keys for the given pattern", async () => {
      await redisCache.set("foo", "bar");
      const arrayOfKeys = await redisCache.store.keys("f*");
      expect(arrayOfKeys).not.toEqual(null);
      expect(arrayOfKeys.indexOf("foo")).not.toEqual(-1);
    });

    it("should return an array of keys without pattern", async () => {
      await redisCache.set("foo", "bar");
      const arrayOfKeys = await redisCache.store.keys();

      expect(arrayOfKeys).not.toEqual(null);
    });
  });

  describe("isCacheableValue", () => {
    it("should return true when the value is not undefined", () => {
      expect(redisCache.store.isCacheable(0)).toBe(true);
      expect(redisCache.store.isCacheable(100)).toBe(true);
      expect(redisCache.store.isCacheable("")).toBe(true);
      expect(redisCache.store.isCacheable("test")).toBe(true);
    });

    it("should return false when the value is undefined", () => {
      expect(redisCache.store.isCacheable(undefined)).toBe(false);
    });

    it("should return false when the value is null", () => {
      expect(redisCache.store.isCacheable(null)).toBe(false);
    });
  });

  describe("overridable isCacheableValue function", () => {
    let redisCache2: any;

    beforeEach(async () => {
      redisCache2 = await caching(ioRedisStore, {
        ttl: 60,
        isCacheableValue: () => {
          return "I was overridden" as any;
        }
      });
    });

    it("should return its return value instead of the built-in function", () => {
      expect(redisCache2.store.isCacheableValue(0)).toEqual("I was overridden");
    });
  });
});
