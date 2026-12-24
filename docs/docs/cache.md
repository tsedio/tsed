---
description: "Documentation over Cache management provided by Ts.ED framework."
head:
  - - meta
    - name: description
      content: Documentation over Cache management provided by Ts.ED framework. Use decorator to cache Response or returned value by a service.
  - - meta
    - name: keywords
      content: cache ts.ed express koa typescript node.js javascript decorators cache-manager class controller service
---

# Cache

Caching is a great and simple technique that helps improve your app's performance.
It acts as a temporary data store providing high-performance data access.

Ts.ED provides a unified system for caching by using the
popular [`cache-manager`](https://www.npmjs.com/package/cache-manager) Node.js module.
Cache-manager provides various storage to cache content like Redis, MongoDB, etc... and multi caching!

By using the @@UseCache@@ on endpoint methods or on service methods, you'll be able to cache the response returned by
the Ts.ED server
or the result returned by a Service.

## Installation

::: code-group

```sh [npm]
npm install @tsed/platform-cache
```

```sh [yarn]
yarn add @tsed/platform-cache
```

```sh [pnpm]
pnpm add @tsed/platform-cache
```

```sh [bun]
bun add @tsed/platform-cache
```

:::

## Configuration

You just to configure cache options and use the decorator to enable cache.

```typescript
import {Configuration} from "@tsed/di";

@Configuration({
  cache: {
    ttl: 300_000, // default TTL in milliseconds (e.g. 5 minutes)
    store: "memory",
    prefix: "myPrefix" // to namespace all keys related to the cache
    // options depending on the chosen storage type
  }
})
export class Server {}
```

::: warning TTL unit
Ts.ED passes `ttl` to the store unchanged. To decide when to refresh a key, it compares the remaining TTL returned by
the store with `ttl - refreshThreshold`. The `memory` store of `cache-manager` v5 uses milliseconds, but some third-party
stores use seconds. Express `ttl` and `refreshThreshold` in the unit of the store you use. The `Cache-Control` header
assumes milliseconds (see [Configure TTL](#configure-ttl)).
The `@tsed/ioredis` and `@tsed/redis` stores read `ttl` in seconds, for both `set()` and `mset()`.
:::

### Store Engines

- [node-cache-manager-redis](https://github.com/dial-once/node-cache-manager-redis) (
  uses [sol-redis-pool](https://github.com/joshuah/sol-redis-pool))
- [node-cache-manager-redis-store](https://github.com/dabroek/node-cache-manager-redis-store) (
  uses [node_redis](https://github.com/NodeRedis/node_redis))
- [node-cache-manager-ioredis](https://github.com/dabroek/node-cache-manager-ioredis) (
  uses [ioredis](https://github.com/luin/ioredis))
- [node-cache-manager-mongodb](https://github.com/v4l3r10/node-cache-manager-mongodb)
- [node-cache-manager-mongoose](https://github.com/disjunction/node-cache-manager-mongoose)
- [node-cache-manager-fs](https://github.com/hotelde/node-cache-manager-fs)
- [node-cache-manager-fs-binary](https://github.com/sheershoff/node-cache-manager-fs-binary)
- [node-cache-manager-fs-hash](https://github.com/rolandstarke/node-cache-manager-fs-hash)
- [node-cache-manager-hazelcast](https://github.com/marudor/node-cache-manager-hazelcast)
- [node-cache-manager-memcached-store](https://github.com/theogravity/node-cache-manager-memcached-store)
- [node-cache-manager-memory-store](https://github.com/theogravity/node-cache-manager-memory-store)

### Example with mongoose

```typescript
import {Configuration} from "@tsed/di";
import mongoose from "mongoose";

const mongooseStore = require("cache-manager-mongoose");

@Configuration({
  cache: {
    ttl: 300, // default TTL in seconds: cache-manager-mongoose expects seconds
    store: mongooseStore,
    mongoose,
    modelOptions: {
      collection: "caches",
      versionKey: false
    }
  }
})
export class Server {}
```

### Sharing IORedis instance

```typescript
import {Configuration, registerProvider} from "@tsed/di";
import {Logger} from "@tsed/logger";
import Redis from "ioredis";

export const REDIS_CONNECTION = Symbol("redis:connection");
export type REDIS_CONNECTION = Redis;

registerProvider({
  provide: REDIS_CONNECTION,
  deps: [Configuration, Logger],
  async useAsyncFactory(configuration: Configuration, logger: Logger) {
    const cacheSettings = configuration.get("cache");
    const redisSettings = configuration.get("redis");
    const connection = new Redis({...redisSettings, lazyConnect: true});

    cacheSettings.redisInstance = connection;

    try {
      await connection.connect();
      logger.info("Connected to redis database...");
    } catch (error) {
      logger.error({
        event: "REDIS_ERROR",
        error
      });
    }

    return connection;
  },
  hooks: {
    $onDestroy(connection: Redis) {
      return connection.disconnect();
    }
  }
});
```

Then:

```typescript
import {Configuration} from "@tsed/di";
import redisStore from "cache-manager-ioredis";

@Configuration({
  cache: {
    ttl: 300, // default TTL in seconds: cache-manager-ioredis expects seconds
    store: redisStore
  },
  redis: {
    port: 6379
  }
})
export class Server {}
```

::: tip

This example works for a single redis connection. If you look for a complete example with Redis Cluster and Redis single
connection, go to this example:

```sh
https://gist.github.com/Romakita/432b1a8afaa726b41d0baf2456b205aa
```

:::

## Interacting with the cache store

To interact with the cache manager instance, inject it to your class using the @@PlatformCache@@ token, as follows:

```typescript
@Injectable()
export class MyService {
  @Inject()
  cache: PlatformCache;
}
```

The `get` method on the @@PlatformCache@@ instance is used to retrieve items from the cache.

```typescript
const value = await this.cache.get("key");
```

To add an item to the cache, use the `set` method:

```typescript
await this.cache.set("key", "value");
```

The default expiration time of the cache depends on the configured TTL (in milliseconds) on Server configuration level.

You can manually specify a TTL (expiration time in milliseconds) for this specific key, as follows:

```typescript
await this.cache.set("key", "value", {ttl: 1000});
```

To disable the expiration of a key in the `memory` store, set its `ttl` to `null` (or `0`):

```typescript
await this.cache.set("key", "value", {ttl: null});
```

To disable the expiration of every key in the `memory` store, omit the `ttl` configuration property or set it to `0`.
A key stored with its own `ttl` still expires.

::: warning
Third-party stores can replace a missing or `0` TTL with their own default TTL. Check the documentation of your store
before relying on keys that never expire.
:::

To remove an item from the cache, use the `del` method:

```typescript
await this.cache.del("key");
```

To clear the entire cache, use the `reset` method:

```typescript
await this.cache.reset();
```

## Cache response

To enable cache on endpoint, use @@UseCache@@ decorator on a method as follows:

```typescript
import {UseCache} from "@tsed/platform-cache";
import {Controller} from "@tsed/di";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";

@Controller("/my-path")
export class MyController {
  @Get("/:id")
  @UseCache()
  get(@PathParams("id") id: string) {
    return "something with  " + id;
  }
}
```

::: tip Note
UseCache will generate automatically a key based on the class name, the method name and the method arguments. If
@@QueryParams@@ and/or @@PathParams@@ are used on the method, the key will be generated with them. Each argument is
JSON-encoded, so arguments that contain `:` never collide.
According to our previous example, the generated key will be:

```
MyController:get:"1"  // if the id is 1
MyController:get:"2"  // etc...
```

:::

::: warning
Only `GET` endpoints are cached. Also, HTTP server routes that use the native response object (@@Res@@) cannot use the
@@PlatformCacheInterceptor@@.
:::

::: tip Force refresh
Send the `Cache-Control: no-cache` header with your request (or set the same header on the @@PlatformContext@@) to
bypass @@PlatformCacheInterceptor@@ temporarily. This lets you fetch a fresh response without clearing the cache and is
useful for debugging, warm-up scripts, or administrative tooling. You can override this behavior via the `byPass`
option on @@UseCache@@:

- Services/methods that aren't tied to HTTP default to `byPass: false`, meaning caching is always considered unless you opt out.
- Controllers/endpoints default to `byPass: "no-cache"`, so sending `Cache-Control: no-cache` skips both the lookup and write for that request without touching existing entries.
- Supply a predicate `byPass: (args, $ctx) => boolean` when you need finer control (tenant-based bypass, admin flag, etc.).
  :::

## Cache a value

Because @@UseCache@@ uses @@PlatformCacheInterceptor@@ and not a middleware, you can also apply the decorator on any
Service/Provider.

```typescript
import {Injectable} from "@tsed/di";
import {UseCache} from "@tsed/platform-cache";

@Injectable()
export class MyService {
  @UseCache()
  get(id: string) {
    return "something with " + id;
  }
}
```

::: warning
node-cache-manager serialize all data as JSON object. It means, if you want to cache a complex data like an instance of
class, you have to give extra parameters
to the UseCache decorator. Ts.ED will use @@deserialize@@ function based on the given `type` (and `collectionType`) to
return the expected instance.

```typescript
import {Injectable} from "@tsed/di";
import {UseCache} from "@tsed/platform-cache";

@Injectable()
export class MyService {
  @UseCache({type: MyClass})
  get(id: string): MyClass {
    return new MyClass({id});
  }

  @UseCache({type: MyClass, collectionType: Array})
  getAll(): MyClass[] {
    return [new MyClass({id: 1})];
  }
}
```

:::

## Configure key resolver

By default, Ts.ED uses the request VERB & URL (in an HTTP app) or cache key (for other Service and Provider) to
associate cache records with your endpoints.
Nevertheless, sometimes you might want to set up the generated key based on different factors, for example, using HTTP
headers (e.g. Authorization to properly identify profile endpoints).

There are two ways to do that. The first one is to configure it globally on the Server:

```typescript
import {Configuration} from "@tsed/di";
import {PlatformContext} from "@tsed/platform-http";

@Configuration({
  cache: {
    keyResolver(args: any[], $ctx?: PlatformContext): string {
      // NOTE $ctx is only available for endpoints
      return "key"
    }
  }
})
```

The second way is to use the `key` option with @@UseCache@@ decorator:

```typescript
import {PlatformContext} from "@tsed/platform-http";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";
import {Controller} from "@tsed/di";

@Controller("/my-path")
export class MyController {
  @Get("/:id")
  @UseCache({key: "key"})
  get(@PathParams("id") id: string) {
    return "something with  " + id;
  }

  @Get("/:id")
  @UseCache({key: (args: any[], $ctx?: PlatformContext) => "key"})
  get(@PathParams("id") id: string) {
    return "something with  " + id;
  }
}
```

## Configure TTL

TTL can be defined per endpoint with @@UseCache@@ (in milliseconds):

```typescript
import {PlatformContext} from "@tsed/platform-http";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";
import {Controller} from "@tsed/di";

@Controller("/my-path")
export class MyController {
  @Get("/:id")
  @UseCache({ttl: 500_000})
  get(@PathParams("id") id: string) {
    return "something with  " + id;
  }
}
```

The response also gets a `Cache-Control: max-age=<seconds>` header. Ts.ED converts the TTL from milliseconds
to whole seconds, so `ttl: 500_000` sends `max-age=500`. This conversion assumes a TTL in milliseconds, the unit of the
`cache-manager` v5 stores: with a store that reads seconds, the result is also rounded down, so `ttl: 300` sends
`max-age=0`: HTTP caches may still store the response, but treat it as stale at once and revalidate it before reuse.

## Define when a value can be cached <Badge text="7.6.0+" />

Sometimes, you don't want to store in cache a value because it isn't consistent to store it.
For example, you can avoid caching data when the result is nullish:

```typescript
import {PlatformContext} from "@tsed/platform-http";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";
import {Controller} from "@tsed/di";

@Controller("/my-path")
export class MyController {
  @Get("/:id")
  @UseCache({ttl: 500_000, canCache: "non-nullish"})
  get(@PathParams("id") id: string) {
    return null;
  }
}
```

In this case, the UseCache interceptor will ignore result that `undefined` or `null`.

You can also provide a custom function to ignore result:

```typescript
import {PlatformContext} from "@tsed/platform-http";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";
import {Controller} from "@tsed/di";

@Controller("/my-path")
export class MyController {
  @Get("/:id")
  @UseCache({ttl: 500_000, canCache: (item: any) => item !== null})
  get(@PathParams("id") id: string) {
    return null;
  }
}
```

## Refresh cache keys in background <Badge text="6.103.0+" />

The `caching` module can refresh cache `keys` in background if you use `UseCache` on a
Service method (not on controller method).
This is done by adding a `refreshThreshold` option to the @@UseCache@@ decorator. Like `ttl`, it is expressed in the unit
of the store (milliseconds for the `memory` store): Ts.ED compares them with the remaining TTL without any conversion.

`refreshThreshold` is the age of a value after which Ts.ED refreshes it: a key cached with `refreshThreshold: 900_000`
is refreshed once it is older than 15 minutes. You can read the refresh frequency directly from the option.

This is the recommended strategy: set a long `ttl` and a short `refreshThreshold`.

- The `refreshThreshold` keeps the value fresh: a read of a value older than the threshold starts a background refresh,
  unless a refresh is already running or a previous refresh is still in its cooldown.
- The long `ttl` is a safety net: the value stays in cache, and is served, even if the source is slow or unavailable
  for a while.

::: tip
`cache-manager` gives the opposite meaning to its own `refreshThreshold` option: it refreshes a key when its remaining
TTL is under the threshold. With Ts.ED, you don't need to compute `ttl - refreshThreshold` to know when a key is
refreshed.
:::

If `refreshThreshold` is set and the store provides a `ttl` method, Ts.ED checks the remaining TTL of the key after it
reads a value from cache. If the remaining TTL is under `ttl - refreshThreshold`, that is, if the value is older than
`refreshThreshold`, Ts.ED spawns a background worker to update the value, following the same rules as standard fetching.
If the store has no `ttl` method, Ts.ED cannot know the age of the value: when a TTL is set, by the decorator or by the
`cache.ttl` configuration, it refreshes the key in background on each read, at most once per cooldown (see below).
Without a TTL, the key is never refreshed in background.

```typescript
const currentTTL = cache.ttl(key);

if (currentTTL < ttl - refreshThreshold) {
  refresh();
}
```

Meanwhile, the system returns the old value.

```typescript
import {PlatformContext} from "@tsed/platform-http";
import {PathParams} from "@tsed/platform-params";
import {Get} from "@tsed/schema";
import {Controller} from "@tsed/di";

@Injectable()
export class MyService {
  @UseCache({ttl: 3_600_000, refreshThreshold: 900_000})
  get(id: string) {
    return "something with " + id;
  }
}
```

In this example, the configured `ttl` is 1 hour (`3_600_000` ms) and the threshold is 15 minutes (`900_000` ms).
So, the key is refreshed in background once it is older than 15 minutes, that is, when its remaining `ttl` is under
45 minutes (between 45 and 46.5 minutes with the jitter described below). Only a read starts a refresh, and that read
still returns the old value: a value read for the first time after 50 minutes is served 50 minutes old. Reads that
arrive before the refresh completes also get the old value; later reads get the refreshed one. Freshness also depends on the refresh
succeeding: if every refresh fails, the key expires after 1 hour, even if the method is called often.

<svg viewBox="0 0 720 270" width="100%" role="img" aria-labelledby="cache-refresh-title cache-refresh-desc" style="max-width: 720px; font-family: var(--vp-font-family-base); font-size: 13px">
  <title id="cache-refresh-title">refreshThreshold in Ts.ED and in cache-manager</title>
  <desc id="cache-refresh-desc">With ttl 1 hour and refreshThreshold 15 minutes, Ts.ED refreshes a value once it is older than 15 minutes. cache-manager refreshes it once its remaining TTL is under 15 minutes, that is, after 45 minutes.</desc>
  <!-- ttl bracket -->
  <path d="M150 34 v-6 h540 v6" style="fill: none; stroke: var(--vp-c-text-2)" />
  <text x="420" y="22" text-anchor="middle" style="fill: var(--vp-c-text-1)">ttl: 1 h</text>
  <!-- Ts.ED row -->
  <text x="0" y="56" style="fill: var(--vp-c-text-1); font-weight: 600">Ts.ED</text>
  <text x="0" y="72" style="fill: var(--vp-c-text-2)">threshold = age</text>
  <rect x="150" y="44" width="121.5" height="32" style="fill: var(--vp-c-brand-soft)" />
  <rect x="271.5" y="44" width="13.5" height="32" style="fill: var(--vp-c-warning-1); opacity: 0.35" />
  <rect x="285" y="44" width="405" height="32" style="fill: var(--vp-c-warning-soft)" />
  <text x="210" y="64" text-anchor="middle" style="fill: var(--vp-c-text-1)">Fresh</text>
  <text x="487" y="64" text-anchor="middle" style="fill: var(--vp-c-text-1)">Next call refreshes in background, old value served</text>
  <path d="M150 82 v6 h135 v-6" style="fill: none; stroke: var(--vp-c-brand-1)" />
  <text x="150" y="102" style="fill: var(--vp-c-brand-1); font-weight: 600">refreshThreshold: 15 min</text>
  <text x="150" y="117" style="fill: var(--vp-c-text-2)">minus a jitter of up to 10%</text>
  <!-- cache-manager row -->
  <text x="0" y="152" style="fill: var(--vp-c-text-1); font-weight: 600">cache-manager</text>
  <text x="0" y="168" style="fill: var(--vp-c-text-2)">threshold = remaining</text>
  <rect x="150" y="140" width="405" height="32" style="fill: var(--vp-c-brand-soft)" />
  <rect x="555" y="140" width="135" height="32" style="fill: var(--vp-c-warning-soft)" />
  <text x="352" y="160" text-anchor="middle" style="fill: var(--vp-c-text-1)">Fresh</text>
  <text x="622" y="160" text-anchor="middle" style="fill: var(--vp-c-text-1)">Refresh</text>
  <path d="M555 178 v6 h135 v-6" style="fill: none; stroke: var(--vp-c-brand-1)" />
  <text x="690" y="198" text-anchor="end" style="fill: var(--vp-c-brand-1); font-weight: 600">refreshThreshold: 15 min</text>
  <text x="690" y="213" text-anchor="end" style="fill: var(--vp-c-text-2)">refresh starts at 60 − 15 = 45 min</text>
  <!-- expiry line -->
  <line x1="690" y1="40" x2="690" y2="176" style="stroke: var(--vp-c-text-1); stroke-width: 2" />
  <!-- axis -->
  <line x1="150" y1="236" x2="690" y2="236" style="stroke: var(--vp-c-divider)" />
  <g style="stroke: var(--vp-c-divider)">
    <line x1="150" y1="232" x2="150" y2="240" />
    <line x1="285" y1="232" x2="285" y2="240" />
    <line x1="420" y1="232" x2="420" y2="240" />
    <line x1="555" y1="232" x2="555" y2="240" />
    <line x1="690" y1="232" x2="690" y2="240" />
  </g>
  <g style="fill: var(--vp-c-text-2)" text-anchor="middle">
    <text x="150" y="254">0</text>
    <text x="285" y="254">15 min</text>
    <text x="420" y="254">30 min</text>
    <text x="555" y="254">45 min</text>
    <text x="690" y="254" text-anchor="end">60 min: expires</text>
  </g>
  <text x="0" y="254" style="fill: var(--vp-c-text-2)">Age of the value</text>
</svg>

Ts.ED subtracts a jitter of up to 10% of `refreshThreshold`, derived from the key, so that keys don't all refresh at the
same time. In this example, a key is refreshed once it is between 13.5 and 15 minutes old. After a refresh, the key
cannot be refreshed again for half of the threshold (about 7 minutes here).

## Refresh cached value <Badge text="7.9.0+" />

A service method response can be cached by using the `@UseCache` decorator. Sometimes, we need to explicitly refresh the
cached data because the consumed data backend state has changed. By implementing a notifications service, the backend
data can trigger an event to tell your API that the data has changed.

Here is a simple refresh example based on the centralized key helpers from `PlatformCache`:

```typescript
import {Inject, Injectable} from "@tsed/di";
import {PlatformCache, UseCache} from "@tsed/platform-cache";

@Injectable()
export class ProductsService {
  @Inject()
  protected pimClient: PimClient;

  @UseCache({prefix: "products", ttl: 3_600_000})
  async getById(id: string) {
    return this.pimClient.get("/products/" + id);
  }
}

@Injectable()
export class CacheRefreshService {
  @Inject()
  protected cache: PlatformCache;

  @Inject()
  protected productsService: ProductsService;

  async refreshProduct(id: string) {
    // Includes the global `cache.prefix` automatically, if configured.
    const keys = await this.cache.getKeysOf(ProductsService, "getById");
    let refreshed = 0;

    for (const key of keys) {
      const cached = await this.cache.getCachedObject(key);
      const [cachedId] = Array.isArray(cached?.args) ? cached.args : [];

      if (cachedId !== id) {
        continue;
      }

      await this.cache.refresh(() => this.productsService.getById(id));
      refreshed++;
    }

    // Optional fallback to warm cache when no existing key was found.
    if (!refreshed) {
      await this.cache.refresh(() => this.productsService.getById(id));
    }
  }
}
```

This example refreshes only matching cached entries and keeps key format concerns centralized in `PlatformCache`.

::: tip
You can also build patterns explicitly with `cache.buildEntryPattern(Target, "method")` when using
`getMatchingKeys(...)` or `deleteMatchingKeys(...)`, without hardcoding key formats.
:::

## Multi caching

Cache-manager provides a way to use multiple caches. To use it, remove `store` option and use `caches` instead:

```typescript
import {Configuration} from "@tsed/di";

@Configuration({
  cache: {
    ttl: 300_000, // default TTL in milliseconds
    caches: [memoryCache, someOtherCache]
    // options depending on the chosen storage type
  }
})
export class Server {}
```

## Disable cache for test

It can sometimes be useful during unit tests to disable the cache. You can do this by setting the `cache` option
to `false`:

```typescript
describe("MyCtrl", () => {
  let request: SuperTest.Agent;
  beforeAll(
    TestMongooseContext.bootstrap(Server, {
      cache: false,
      mount: {
        "/rest": [MyCtrl]
      }
    })
  );
});
```
