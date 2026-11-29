import {DITest} from "@tsed/di";
import {PlatformCache} from "@tsed/platform-cache";
import IORedisMock from "ioredis-mock";
import type {Redis as IORedis} from "ioredis";

import {IORedisKeyvAdapter} from "./IORedisKeyvAdapter.js";

// @types/ioredis-mock doesn't type the default export as a constructor
const Redis = IORedisMock as unknown as new (options?: Record<string, unknown>) => IORedis;

describe("IORedisKeyvAdapter with PlatformCache", () => {
  let client: IORedis;

  beforeEach(async () => {
    client = new Redis();
    await client.flushall();
    await client.set("other", "value");

    await DITest.create({cache: {store: new IORedisKeyvAdapter(client), ttl: 10}});
  });
  afterEach(() => DITest.reset());

  it("should set, list and reset the keys of the namespace and keep the other keys", async () => {
    const cache = await DITest.invoke<PlatformCache>(PlatformCache);

    await cache.set("prefix:key", {a: 1});

    expect(await client.exists("tsed:prefix:key")).toEqual(1);
    expect(await client.pttl("tsed:prefix:key")).toBeGreaterThan(9000);
    expect(await cache.get("prefix:key")).toEqual({a: 1});
    expect(await cache.keys()).toEqual(["prefix:key"]);
    expect(await cache.keys("prefix:*")).toEqual(["prefix:key"]);

    await cache.reset();

    expect(await cache.get("prefix:key")).toBeUndefined();
    expect(await client.keys("*")).toEqual(["other"]);
  });
});
