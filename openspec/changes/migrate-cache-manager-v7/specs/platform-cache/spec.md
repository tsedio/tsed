## ADDED Requirements

### Requirement: Cache built with cache-manager v7 from Keyv stores

`@tsed/platform-cache` SHALL create its cache with cache-manager v7 `createCache()` when the `cache` setting is enabled, expose it as `PlatformCache.cache` and pass it to `$onCreateCacheManager` listeners. `store` SHALL accept `"memory"` (default), a `Keyv` or a Keyv store adapter; `stores` SHALL accept a list of them (multi-tier, precedence over `store`). Numeric cache options (`ttl`, `refreshThreshold`, ...) SHALL be forwarded.

#### Scenario: Default memory store

- **WHEN** an app sets `cache: {ttl: 300}` without `store`
- **THEN** `PlatformCache.cache` is a cache-manager v7 cache with one in-memory Keyv store

#### Scenario: Bounded memory store

- **WHEN** an app sets `cache: {max: 2}` and sets three keys in a row
- **THEN** the least recently used key is evicted and `PlatformCache.keys()` returns the two remaining keys

#### Scenario: Multi-tier stores

- **WHEN** an app sets `cache.stores` to a memory store and a Keyv store adapter
- **THEN** a value set through `PlatformCache` is written to both stores and a read is served by the first store that holds the key

#### Scenario: Hook receives the v7 cache

- **WHEN** a provider implements `$onCreateCacheManager(cache)`
- **THEN** it is called once at init with the cache-manager v7 `Cache` instance

#### Scenario: Cache disabled

- **WHEN** the `cache` setting is `false` or missing
- **THEN** `PlatformCache.cache` is `undefined`, `wrap()` calls the fetch function directly and `@UseCache` methods are not cached

### Requirement: Store normalization

A Keyv store adapter given as store SHALL be wrapped in a `Keyv` with the `cache.namespace` setting (default `tsed`, also for an empty value; a namespace containing `:` SHALL be rejected), so `keys()` and `reset()` only touch the keys of this namespace. The `"memory"` store SHALL keep values as is (no serialization) and SHALL be bounded to `max` entries (default 500).

#### Scenario: Keyv store adapter given as store

- **WHEN** an app sets `cache.store` to a Keyv store adapter
- **THEN** `PlatformCache.set("prefix:key", value)` calls the adapter with the key `tsed:prefix:key`, and `PlatformCache.keys()` lists `prefix:key`

#### Scenario: Custom namespace

- **WHEN** an app sets `cache: {store: adapter, namespace: "app"}` and the database also holds keys of another namespace
- **THEN** keys are written as `app:<key>` and `PlatformCache.reset()` leaves the other keys untouched

#### Scenario: Invalid or empty namespace

- **WHEN** an app sets `cache.namespace` to `""` or to `app:jobs`
- **THEN** the empty value falls back to `tsed`, and `app:jobs` fails the cache creation with an error

#### Scenario: Memory store keeps value types

- **WHEN** `PlatformCache.set("bytes", new Uint8Array([1, 2]))` is called on the memory store
- **THEN** `PlatformCache.cache.get("bytes")` returns a `Uint8Array`

### Requirement: TTL in seconds across the Ts.ED API

Every TTL of the Ts.ED cache API SHALL be expressed in seconds: the `cache.ttl` and `cache.refreshThreshold` settings, the `ttl` and `refreshThreshold` options of `@UseCache`, the `ttl` of `PlatformCache.set()` and `wrap()`, and the value returned by `PlatformCache.ttl(key)` (remaining seconds, never negative, `undefined` for a missing key or a key without expiry). `PlatformCache` SHALL convert them to milliseconds for cache-manager and Keyv. A `null` TTL SHALL disable the expiration.

#### Scenario: Default TTL in seconds

- **WHEN** an app sets `cache: {ttl: 300}` and sets a key without TTL
- **THEN** the key expires after 300 seconds, whatever the store

#### Scenario: Remaining TTL of a key

- **WHEN** a key was set with `{ttl: 10}`, 4 seconds ago
- **THEN** `PlatformCache.ttl(key)` returns 6

#### Scenario: Key without expiry

- **WHEN** a key was set with `{ttl: null}`
- **THEN** it never expires and `PlatformCache.ttl(key)` returns `undefined`

#### Scenario: Milliseconds given to the store adapter

- **WHEN** `PlatformCache.set("key", value, {ttl: 10})` is called with a Keyv store adapter
- **THEN** the adapter receives a TTL of 10000 ms

#### Scenario: Background refresh

- **WHEN** a `@UseCache({ttl: 10, refreshThreshold: 2})` entry has 1.5 seconds left and is read
- **THEN** the cached value is returned and the method is called once in background to refresh the entry

### Requirement: Key listing and deletion by pattern

`PlatformCache.keys(pattern?)` SHALL list the keys of the first store: through the adapter `keys(pattern)` when provided, otherwise through the Keyv iterator filtered by the glob `pattern`, otherwise as an empty list. `deleteKeys(pattern)` SHALL delete the keys of `keys(pattern)`; `getMatchingKeys` / `deleteMatchingKeys` SHALL keep matching with `micromatch`. `reset()` SHALL clear every store.

#### Scenario: Pattern on the memory store

- **WHEN** the memory store holds `a:1`, `a:2` and `b:1`
- **THEN** `PlatformCache.keys("a:*")` returns `a:1` and `a:2`, and `deleteKeys("a:*")` leaves only `b:1`

#### Scenario: Store without key listing

- **WHEN** the primary store adapter has neither `scanKeys()` nor a Keyv iterator
- **THEN** `PlatformCache.keys()` returns an empty list

#### Scenario: Reset

- **WHEN** `PlatformCache.reset()` is called
- **THEN** every configured store is cleared

### Requirement: Published declarations type-check

The published declarations of `@tsed/platform-cache` SHALL only reference types from its declared `dependencies` and peer dependencies (`cache-manager@^7`, `keyv@^5`), and SHALL NOT import cache-manager internal paths.

#### Scenario: Consumer with strict lib check

- **WHEN** a consumer project installed with pnpm and `skipLibCheck: false` imports `@tsed/platform-cache`
- **THEN** `tsc --noEmit` reports no error, without installing `cache-manager` or `keyv` in the consumer
