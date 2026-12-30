import {caching as cacheManager, multiCaching} from "cache-manager";
import {PlatformCache} from "./PlatformCache.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {UseCache} from "../decorators/useCache.js";
import {logger} from "@tsed/di";
import {Property} from "@tsed/schema";

function createCacheFixture() {
  const map = new Map();
  return {
    get: vi.fn().mockImplementation((key) => {
      return Promise.resolve(map.get(key));
    }),
    set: vi.fn().mockImplementation((key, value) => {
      return Promise.resolve(map.set(key, value));
    }),
    wrap: vi.fn().mockImplementation((key, fn) => {
      return fn();
    }),
    reset: vi.fn().mockImplementation(() => {
      map.clear();
    }),
    del: vi.fn().mockImplementation((key) => {
      map.delete(key);
    }),

    store: {
      keys: vi.fn().mockImplementation(() => {
        return [...map.keys()];
      }),
      ttl: vi.fn()
    }
  };
}

vi.mock("cache-manager");

describe("PlatformCache", () => {
  describe("with legacy single cache", () => {
    let caching: ReturnType<typeof createCacheFixture>;

    beforeEach(async () => {
      caching = createCacheFixture();

      vi.mocked(cacheManager).mockReturnValue(caching as any);

      await PlatformTest.create({
        cache: {
          store: {create: () => caching},
          ttl: 300_000
        }
      });
    });

    afterEach(() => {
      return PlatformTest.reset();
    });

    it("should create single cache", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      expect(cacheManager.disabled()).toEqual(false);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");
      expect(await cacheManager.get("key")).toBe("value");
      expect(await cacheManager.get("key2")).toBe("value2");

      await cacheManager.del("key2");

      expect(await cacheManager.get("key2")).toBeUndefined();

      await cacheManager.reset();

      expect(await cacheManager.get("key")).toBeUndefined();

      const result = await cacheManager.wrap("key", () => {
        return Promise.resolve("valuePromised");
      });

      expect(result).toBe("valuePromised");
    });
  });
  describe("with single cache", () => {
    let caching: ReturnType<typeof createCacheFixture>;

    beforeEach(async () => {
      caching = createCacheFixture();

      vi.mocked(cacheManager).mockReturnValue(caching as any);

      await PlatformTest.create({
        cache: {
          store: "memory",
          ttl: 300_000
        }
      });
    });

    afterEach(() => {
      return PlatformTest.reset();
    });

    it("should create single cache", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      expect(cacheManager.disabled()).toEqual(false);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");
      expect(await cacheManager.get("key")).toBe("value");
      expect(await cacheManager.get("key2")).toBe("value2");

      await cacheManager.del("key2");

      expect(await cacheManager.get("key2")).toBeUndefined();

      await cacheManager.reset();

      expect(await cacheManager.get("key")).toBeUndefined();

      const result = await cacheManager.wrap("key", () => {
        return Promise.resolve("valuePromised");
      });

      expect(result).toBe("valuePromised");
    });

    it("should disable the expiration when ttl is null", async () => {
      const platformCache = PlatformTest.get<PlatformCache>(PlatformCache);

      await platformCache.set("key", "value", {ttl: null});

      expect(caching.set).toHaveBeenCalledWith("key", "value", 0);
    });

    it("should pass the ttl to the store", async () => {
      const platformCache = PlatformTest.get<PlatformCache>(PlatformCache);

      await platformCache.set("key", "value", {ttl: 1000});
      await platformCache.set("key2", "value");

      expect(caching.set).toHaveBeenCalledWith("key", "value", 1000);
      expect(caching.set).toHaveBeenCalledWith("key2", "value", undefined);
    });

    it("should return the calculated calculateTTL", () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      expect(cacheManager.calculateTTL({}, 400)).toBe(400);
      expect(cacheManager.calculateTTL({}, () => 200)).toBe(200);
      expect(cacheManager.calculateTTL({})).toBe(300_000);
      expect(cacheManager.calculateTTL()).toBe(300_000);
    });

    it("should return undefined when ttl and defaultTtl are undefined", () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      vi.spyOn(cacheManager, "defaultTtl").mockReturnValue(undefined);

      expect(cacheManager.calculateTTL({})).toBeUndefined();
    });

    it("should get matching keys", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");

      const keys1 = await cacheManager.getMatchingKeys("key*");
      const keys2 = await cacheManager.getMatchingKeys("key2");

      expect(keys1).toEqual(["key", "key2"]);
      expect(keys2).toEqual(["key2"]);
    });
    it("should get keys of a given class/method", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      class Test {
        @UseCache({
          prefix: "TEST"
        })
        async test() {}
      }

      await cacheManager.set(cacheManager.buildEntryKey(Test, "test", "arg"), "value");
      await cacheManager.set(cacheManager.buildEntryKey(Test, "test", "arg2"), "value2");

      const keys = await cacheManager.getKeysOf(Test, "test");

      expect(keys).toEqual(["TEST:arg", "TEST:arg2"]);
    });

    it("should include global cache prefix when getting keys of a given class/method", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      class Test {
        @UseCache({
          prefix: "TEST"
        })
        async test() {}
      }

      vi.spyOn(cacheManager, "cachePrefix").mockReturnValue("GLOBAL");

      await cacheManager.set(cacheManager.buildEntryKey(Test, "test", "arg"), "value");
      await cacheManager.set(cacheManager.buildEntryKey(Test, "test", "arg2"), "value2");

      const keys = await cacheManager.getKeysOf(Test, "test");

      expect(keys).toEqual(["GLOBAL:TEST:arg", "GLOBAL:TEST:arg2"]);
    });

    it("should delete matching keys (native)", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");

      const keys1 = await cacheManager.keys("key*");
      const keys2 = await cacheManager.deleteKeys("key*");

      expect(keys1).toEqual(["key", "key2"]);
      expect(keys2).toEqual(["key", "key2"]);
    });

    it("should delete matching keys", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");

      const keys1 = await cacheManager.getMatchingKeys("key*");
      const keys2 = await cacheManager.deleteMatchingKeys("key*");

      expect(keys1).toEqual(["key", "key2"]);
      expect(keys2).toEqual(["key", "key2"]);
    });

    it("should match raw patterns against prefixed keys in getMatchingKeys/deleteMatchingKeys", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      vi.spyOn(cacheManager, "cachePrefix").mockReturnValue("TEST");
      await cacheManager.set("TEST:user:1", "value1");
      await cacheManager.set("TEST:user:2", "value2");

      const matched = await cacheManager.getMatchingKeys("user:*");
      expect(matched).toEqual(["TEST:user:1", "TEST:user:2"]);

      const deleted = await cacheManager.deleteMatchingKeys("user:*");
      expect(deleted).toEqual(["TEST:user:1", "TEST:user:2"]);
      expect(await cacheManager.get("TEST:user:1")).toBeUndefined();
    });

    it("should escape micromatch metacharacters in cache.prefix during getMatchingKeys", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      vi.spyOn(cacheManager, "cachePrefix").mockReturnValue("v1?{a,b}(prod)");
      await cacheManager.set("v1?{a,b}(prod):user:1", "keep-match");
      await cacheManager.set("v1Xa(prod):user:1", "unrelated-wildcard");
      await cacheManager.set("v1?b(prod):user:1", "unrelated-brace");

      const matched = await cacheManager.getMatchingKeys("user:*");
      expect(matched).toEqual(["v1?{a,b}(prod):user:1"]);
    });

    describe("defaultKeyResolver()", () => {
      it("return the default key resolver from settings", () => {
        const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);
        const keyResolver = cacheManager.defaultKeyResolver();

        const value = keyResolver(["test"], {});
        expect(value).toEqual('"test"');

        const value2 = keyResolver([{test: "test"}], {});
        expect(value2).toEqual('{"test":"test"}');
      });

      it("give different keys to argument lists that joined the same way", () => {
        const keyResolver = PlatformTest.get<PlatformCache>(PlatformCache).defaultKeyResolver();

        expect(keyResolver(["a:b", "c"])).not.toEqual(keyResolver(["a", "b:c"]));

        const keys = [
          [null],
          [undefined],
          [""],
          ["null"],
          ["undefined"],
          [],
          [1],
          ["1"],
          [NaN],
          [Infinity],
          [-Infinity],
          ["NaN"],
          [() => 1],
          [() => 2],
          [[]],
          [new Date("2026-01-01T00:00:00Z")],
          ["2026-01-01T00:00:00.000Z"],
          [new Date("invalid")],
          [0n],
          [0],
          ["0"],
          [[0n]],
          [[0]],
          [["0"]],
          [{id: 0n}],
          [{id: 0}]
        ].map((args) => keyResolver(args));
        expect(new Set(keys).size).toEqual(keys.length);
      });
    });

    describe("ttl()", () => {
      it("return calculateTTL of the given key", async () => {
        const cacheManager: any = PlatformTest.get<PlatformCache>(PlatformCache);

        cacheManager.cache.store.ttl.mockReturnValue(10);

        const result = await cacheManager.ttl("test");
        expect(result).toEqual(10);
      });

      it("return undefined when store isn't defined", async () => {
        const cacheManager: any = PlatformTest.get<PlatformCache>(PlatformCache);

        delete cacheManager.cache.store.ttl;

        const result = await cacheManager.ttl("test");
        expect(result).toEqual(undefined);
      });
    });
    describe("get()", () => {
      it("deserialize the stored value with the given type", async () => {
        class User {
          @Property()
          id: string;

          @Property()
          name: string;
        }

        const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);
        await cacheManager.set("user", {id: "1", name: "John"});

        const user = await cacheManager.get<User>("user", {type: User});

        expect(user).toBeInstanceOf(User);
        expect(user).toEqual(Object.assign(new User(), {id: "1", name: "John"}));
      });
    });

    describe("getCachedObject()", () => {
      it("should get key from cache", async () => {
        const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

        await cacheManager.setCachedObject("key", {data: "data"}, {ttl: 10});
        const result = await cacheManager.getCachedObject("key");

        expect(result).toEqual({
          data: '{"data":"data"}',
          ttl: 10
        });
      });
      it("should catch and log error", async () => {
        const cacheManager: any = PlatformTest.get<PlatformCache>(PlatformCache);
        const error = new Error("message");

        vi.spyOn(cacheManager, "get").mockRejectedValue(error);
        const errorSpy = vi.spyOn(logger(), "error");

        await cacheManager.getCachedObject("key");

        expect(cacheManager.get).toHaveBeenCalledWith("key");
        expect(errorSpy).toHaveBeenCalledWith({
          error_message: "message",
          error_name: "Error",
          error_stack: expect.any(String),
          event: "CACHE_ERROR",
          method: "getCachedObject"
        });
      });
    });
    describe("setCachedObject()", () => {
      it("should set cached object without ttl when ttl is undefined", async () => {
        const cacheManager: any = PlatformTest.get<PlatformCache>(PlatformCache);
        vi.spyOn(cacheManager, "set");

        await cacheManager.setCachedObject("key", {data: "data"}, {});

        expect(cacheManager.set).toHaveBeenCalledWith("key", {data: '{"data":"data"}'}, undefined);
      });

      it("should catch and log error", async () => {
        const cacheManager: any = PlatformTest.get<PlatformCache>(PlatformCache);
        const error = new Error("message");

        vi.spyOn(cacheManager, "set").mockRejectedValue(error);
        const errorSpy = vi.spyOn(logger(), "error");

        await cacheManager.setCachedObject("key", {data: "data"}, {ttl: 10});

        expect(cacheManager.set).toHaveBeenCalledWith("key", {data: '{"data":"data"}', ttl: 10}, {ttl: 10});
        expect(errorSpy).toHaveBeenLastCalledWith({
          error_message: "message",
          error_name: "Error",
          error_stack: expect.any(String),
          event: "CACHE_ERROR",
          method: "setCachedObject"
        });
      });
    });
    describe("refresh()", () => {
      it("should set the call context with forceRefresh to true", async () => {
        const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

        expect(cacheManager.isForceRefresh()).toEqual(false);

        await cacheManager.refresh(() => {
          expect(cacheManager.isForceRefresh()).toEqual(true);
        });

        expect(cacheManager.isForceRefresh()).toEqual(false);
      });
    });
  });
  describe("with multiple cache", () => {
    let caching: ReturnType<typeof createCacheFixture>;
    beforeEach(() => {
      caching = createCacheFixture();

      vi.mocked(multiCaching).mockReturnValue(caching as any);

      return PlatformTest.create({
        cache: {
          caches: [{}, {}] as any[],
          ttl: 300_000
        }
      });
    });
    afterEach(() => {
      return PlatformTest.reset();
    });

    it("should create multiple cache", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");
      expect(await cacheManager.get("key")).toBe("value");
      expect(await cacheManager.get("key2")).toBe("value2");
      expect(await cacheManager.keys()).toEqual(["key", "key2"]);

      await cacheManager.del("key2");

      expect(await cacheManager.get("key2")).toBeUndefined();

      await cacheManager.reset();

      expect(await cacheManager.get("key")).toBeUndefined();

      const result = await cacheManager.wrap("key", () => {
        return Promise.resolve("valuePromised");
      });

      expect(result).toBe("valuePromised");
    });
  });
  describe("with disabled cache", () => {
    beforeEach(() =>
      PlatformTest.create({
        cache: false
      })
    );
    afterEach(() => PlatformTest.reset());

    it("should mock methods", async () => {
      const cacheManager = PlatformTest.get<PlatformCache>(PlatformCache);

      expect(cacheManager.disabled()).toEqual(true);

      await cacheManager.set("key", "value");
      await cacheManager.set("key2", "value2");
      expect(await cacheManager.get("key")).toBeUndefined();
      expect(await cacheManager.get("key2")).toBeUndefined();

      await cacheManager.del("key2");

      expect(await cacheManager.get("key2")).toBeUndefined();

      await cacheManager.reset();

      expect(await cacheManager.get("key")).toBeUndefined();
      expect(await cacheManager.keys()).toEqual([]);

      const result = await cacheManager.wrap("key", () => {
        return Promise.resolve("valuePromised");
      });

      expect(result).toBe("valuePromised");
    });
  });
});
