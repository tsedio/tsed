import {type Cache, caching} from "cache-manager";
import {RedisStore, redisStore} from "./RedisStore.js";
import {catchAsyncError} from "@tsed/core";

vi.mock("redis", () => {
  const createCacheClient = () => {
    const cache = new Map<string, any>();

    return {
      cache,
      connect: vi.fn(() => Promise.resolve()),
      disconnect: vi.fn(() => Promise.resolve()),
      set: vi.fn((key: string, value: any) => {
        cache.set(key, {value, ttl: -1});
        return Promise.resolve("OK");
      }),
      setEx: vi.fn((key: string, ttl: number, value: any) => {
        cache.set(key, {value, ttl});
        return Promise.resolve("OK");
      }),
      get: vi.fn((key: string) => Promise.resolve(cache.get(key)?.value)),
      mSet: vi.fn((entries: Record<string, string>) => {
        Object.entries(entries).forEach(([key, value]) => cache.set(key, {value, ttl: -1}));
        return Promise.resolve("OK");
      }),
      mGet: vi.fn((keys: string[]) => Promise.resolve(keys.map((key) => cache.get(key)?.value))),
      del: vi.fn((...keys: (string | string[])[]) => {
        keys.flat().forEach((key) => cache.delete(key));
        return Promise.resolve(1);
      }),
      unlink: vi.fn((keys: string | string[]) => {
        ([] as string[]).concat(keys).forEach((key) => cache.delete(key));
        return Promise.resolve(1);
      }),
      scan: vi.fn((cursor: string | number, options?: {MATCH?: string; COUNT?: number}) => {
        const pattern = options?.MATCH || "*";
        const escaped = pattern
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replace(/\*/g, ".*")
          .replace(/\?/g, ".");
        const regex = new RegExp(`^${escaped}$`);
        const allKeys = [...cache.keys()].filter((k) => regex.test(k));
        const start = Number(cursor) || 0;
        const pageSize = options?.COUNT && options.COUNT > 0 ? options.COUNT : allKeys.length || 1;
        const page = allKeys.slice(start, start + pageSize);
        const next = start + pageSize < allKeys.length ? String(start + pageSize) : "0";
        return Promise.resolve({cursor: next, keys: page});
      }),
      flushDb: vi.fn(() => {
        cache.clear();
        return Promise.resolve("OK");
      }),
      flushAll: vi.fn(() => {
        cache.clear();
        return Promise.resolve("OK");
      }),
      keys: vi.fn(() => Promise.resolve([...cache.keys()])),
      ttl: vi.fn((key: string) => Promise.resolve(cache.get(key)?.ttl || -1)),
      multi: vi.fn(() => {
        const commands: any[] = [];

        const multi: any = {
          setEx: (key: string, ttl: number, value: string) => {
            commands.push({type: "setEx", key, ttl, value});
            return multi;
          },
          set: (key: string, value: string) => {
            commands.push({type: "set", key, value});
            return multi;
          },
          exec: () => {
            commands.forEach((command) => {
              if (command.type === "setEx") {
                cache.set(command.key, {value: command.value, ttl: command.ttl});
              } else {
                cache.set(command.key, {value: command.value, ttl: -1});
              }
            });

            return Promise.resolve([]);
          }
        };

        return multi;
      })
    };
  };

  return {
    createClient: vi.fn(() => createCacheClient()),
    createCluster: vi.fn(() => createCacheClient())
  };
});

let redisCache: Cache<RedisStore>;

describe("RedisStore", () => {
  beforeEach(async () => {
    redisCache = await caching(redisStore, {
      socket: {host: "127.0.0.1", port: 6379},
      ttl: 5
    });

    await redisCache.reset();
  });

  afterEach(async () => {
    await redisCache.store.client.disconnect();
  });

  it("should create redis store", () => {
    const store = new RedisStore({
      socket: {host: "127.0.0.1", port: 6379},
      ttl: 5
    });

    expect(store.getClient()).toBeDefined();
  });

  it("should set/get value", async () => {
    await redisCache.set("foo", "bar");
    expect(await redisCache.get("foo")).toEqual("bar");
  });

  it("should reject non cacheable value", async () => {
    const error = await catchAsyncError(() => redisCache.set("foo", null));
    expect(error?.message).toEqual('"null" is not a cacheable value');
  });

  it("should mset/mget values", async () => {
    await redisCache.store.mset([["foo", "bar"]], 300);
    expect(await redisCache.store.mget("foo")).toEqual(["bar"]);
  });

  it("should use the same ttl unit for set() and mset()", async () => {
    await redisCache.set("foo", "bar", 300);
    await redisCache.store.mset([["foo2", "bar"]], 300);

    expect(await redisCache.store.ttl("foo")).toEqual(300);
    expect(await redisCache.store.ttl("foo2")).toEqual(300);
  });

  it("should flush only the current db (not flushAll) when no prefix is configured", async () => {
    const client = redisCache.store.client as any;
    client.flushDb.mockClear();
    client.flushAll.mockClear();

    await redisCache.set("foo", "bar");
    await redisCache.reset();

    expect(client.flushDb).toHaveBeenCalledTimes(1);
    expect(client.flushAll).not.toHaveBeenCalled();
  });

  it("should scan and unlink only prefixed cache keys without deleting non-cache keys", async () => {
    const sharedClient = redisCache.store.client as any;
    sharedClient.flushAll.mockClear();
    sharedClient.flushDb.mockClear();
    sharedClient.scan.mockClear();
    sharedClient.unlink.mockClear();

    const store = new RedisStore({
      redisInstance: sharedClient,
      prefix: "cache:",
      ttl: 60
    });

    await sharedClient.set("session:123", '"keep-session"');
    await sharedClient.set("oidc:token", '"keep-oidc"');
    await store.set("cache:item1", "v1");
    await store.set("cache:item2", "v2");

    await store.reset();

    expect(sharedClient.flushAll).not.toHaveBeenCalled();
    expect(sharedClient.flushDb).not.toHaveBeenCalled();
    expect(sharedClient.scan).toHaveBeenCalledWith("0", {MATCH: "cache:*", COUNT: 100});
    expect(sharedClient.unlink).toHaveBeenCalledWith(["cache:item1", "cache:item2"]);
    expect(await sharedClient.get("session:123")).toEqual('"keep-session"');
    expect(await sharedClient.get("oidc:token")).toEqual('"keep-oidc"');
    expect(await store.get("cache:item1")).toBeUndefined();
    expect(await store.get("cache:item2")).toBeUndefined();
  });

  it("should scan each master node and unlink keys individually on a cluster to avoid CROSSSLOT errors", async () => {
    const makeMaster = (initial: [string, string][]) => {
      const map = new Map(initial);
      return {
        map,
        scan: vi.fn(async (_cursor: string, opts: {MATCH: string}) => {
          const prefix = opts.MATCH.replace(/\*$/, "");
          return {cursor: "0", keys: [...map.keys()].filter((k) => k.startsWith(prefix))};
        }),
        unlink: vi.fn(async (key: string | string[]) => {
          if (Array.isArray(key) && key.length > 1) {
            throw new Error("CROSSSLOT Keys in request don't hash to the same slot");
          }
          ([] as string[]).concat(key).forEach((k) => map.delete(k));
          return 1;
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
      masters: [{id: "m1"}, {id: "m2"}],
      nodeClient: vi.fn(async (m: {id: string}) => (m.id === "m1" ? m1 : m2))
    };

    const store = new RedisStore({
      redisInstance: cluster as any,
      prefix: "cache:"
    });

    await store.reset();

    expect(cluster.nodeClient).toHaveBeenCalledTimes(2);
    expect([...m1.map.keys()]).toEqual(["session:1"]);
    expect([...m2.map.keys()]).toEqual(["bull:job"]);
  });

  it("should escape glob characters in prefix, paginate multi-cursor scans, and fall back to del when unlink is unavailable", async () => {
    const pages = [
      {cursor: "1", keys: ["v1[prod]:a"]},
      {cursor: "0", keys: ["v1[prod]:b"]}
    ];
    const del = vi.fn(async () => 1);
    const scan = vi.fn(async () => pages.shift()!);
    const client = {
      scan,
      del
    };

    const store = new RedisStore({
      redisInstance: client as any,
      prefix: "v1[prod]:"
    });

    await store.reset();

    expect(scan).toHaveBeenNthCalledWith(1, "0", {MATCH: "v1\\[prod\\]:*", COUNT: 100});
    expect(scan).toHaveBeenNthCalledWith(2, "1", {MATCH: "v1\\[prod\\]:*", COUNT: 100});
    expect(del).toHaveBeenNthCalledWith(1, "v1[prod]:a");
    expect(del).toHaveBeenNthCalledWith(2, "v1[prod]:b");
  });

  it("should apply store prefix consistently across set/get/del/reset without double-prefixing PlatformCache keys", async () => {
    const sharedClient = redisCache.store.client as any;
    const store = new RedisStore({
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

    expect(await store.get("item")).toBeUndefined();
    expect(await store.get("myPrefix:MyService:get:1")).toBeUndefined();
    expect(await sharedClient.get("session:123")).toEqual('"keep-session"');
    expect(await sharedClient.get("myPrefixOther:1")).toEqual('"keep-sibling-prefix"');
  });

  it("should not reconnect a supplied redisInstance and should throw if cluster masters are empty on reset", async () => {
    const connectSpy = vi.fn(() => Promise.reject(new Error("Cluster already open")));
    const emptyCluster = {
      connect: connectSpy,
      masters: [],
      nodeClient: vi.fn()
    };

    const store = new RedisStore({
      redisInstance: emptyCluster as any,
      prefix: "cache:"
    });

    expect(connectSpy).not.toHaveBeenCalled();

    const err = await catchAsyncError(() => store.reset());
    expect(err?.message).toEqual("Cannot reset the Redis cluster: no master nodes are available");
  });

  it("should await owned cluster connection on reset and propagate connection failures", async () => {
    const {createCluster} = await import("redis");
    const m1 = {
      flushDb: vi.fn(async () => "OK")
    };
    let resolveConnect!: () => void;
    const ownedCluster: any = {
      isOpen: true,
      isReady: false,
      masters: [] as any[],
      nodeClient: vi.fn(async () => m1),
      connect: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveConnect = () => {
              ownedCluster.masters = [{id: "m1"}];
              ownedCluster.isReady = true;
              resolve();
            };
          })
      )
    };
    (createCluster as any).mockReturnValueOnce(ownedCluster);

    const store = new RedisStore({
      clusterConfig: {nodes: [{url: "redis://127.0.0.1:7000"}] as any}
    });

    const resetPromise = store.reset();
    resolveConnect();
    await resetPromise;
    expect(m1.flushDb).toHaveBeenCalledTimes(1);

    const failingCluster: any = {
      masters: [],
      nodeClient: vi.fn(),
      connect: vi.fn(() => Promise.reject(new Error("ECONNREFUSED")))
    };
    (createCluster as any).mockReturnValueOnce(failingCluster);

    const failingStore = new RedisStore({
      clusterConfig: {nodes: [{url: "redis://127.0.0.1:7000"}] as any}
    });
    const err = await catchAsyncError(() => failingStore.reset());
    expect(err?.message).toEqual("ECONNREFUSED");
  });

  it("should clear stale rejected startup connectPromise after client recovers and escape prefix in keys()", async () => {
    const {createClient} = await import("redis");
    const keysSpy = vi.fn(async () => ["v1[prod]:item"]);
    const flushDb = vi.fn(async () => "OK");
    const recoveringClient: any = {
      isReady: false,
      isOpen: false,
      connect: vi.fn(() => Promise.reject(new Error("ECONNREFUSED"))),
      flushDb,
      keys: keysSpy
    };
    (createClient as any).mockReturnValueOnce(recoveringClient);

    const store = new RedisStore({socket: {host: "127.0.0.1", port: 6379}});
    expect((await catchAsyncError(() => store.reset()))?.message).toEqual("ECONNREFUSED");

    // Simulate successful later recovery
    recoveringClient.isReady = true;
    recoveringClient.isOpen = true;
    await store.reset();
    expect(flushDb).toHaveBeenCalledTimes(1);

    const prefixedStore = new RedisStore({redisInstance: recoveringClient, prefix: "v1[prod]"});
    await prefixedStore.keys();
    await prefixedStore.keys("v1[prod]:item*");
    expect(keysSpy).toHaveBeenNthCalledWith(1, "v1\\[prod\\]:*");
    expect(keysSpy).toHaveBeenNthCalledWith(2, "v1\\[prod\\]:item*");
  });
});
