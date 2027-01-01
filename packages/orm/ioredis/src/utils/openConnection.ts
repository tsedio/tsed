import {setImmediate, setTimeout} from "node:timers/promises";
import {configuration, logger} from "@tsed/di";
import ioredis, {type Cluster, type Redis, type RedisOptions} from "ioredis";
import {IORedisConfiguration} from "../domain/IORedisConfiguration.js";
import {ioRedisStore} from "../domain/IORedisStore.js";
import {setValue} from "@tsed/core";

const CLOSE_TIMEOUT = 2000;

async function closeConnection(connection: Cluster | Redis) {
  // enableAutoPipelining still holds back the commands of the current tick
  await setImmediate();

  const timer = new AbortController();

  try {
    // without a live connection, quit() would wait behind the queued commands until Redis is back
    if (connection.status === "ready") {
      await Promise.race([
        connection.quit(),
        setTimeout(CLOSE_TIMEOUT, undefined, {signal: timer.signal}).then(() => {
          throw new Error("Redis did not answer quit");
        })
      ]);
    }
  } catch (error) {
    // "end": the app or Redis closed the connection first
    if (connection.status !== "end") {
      logger().warn({event: "REDIS_CLOSE_ERROR", error});
    }
  } finally {
    timer.abort();

    if (connection.status !== "end") {
      connection.disconnect();
    }
  }
}

export async function openConnection(config: IORedisConfiguration, onCreate?: (close: () => Promise<void>) => void) {
  const {name, cache, ...redisOptions} = config;

  const retryStrategy = (times: number) => {
    logger().fatal({event: "REDIS_ERROR", message: `Redis is not responding - Retry count: ${times}`});
    return 2000;
  };

  let connection: Cluster | Redis;

  const reconnectOnError = (err: any) => {
    logger().fatal({
      event: "REDIS_ERROR",
      message: `Redis - Reconnect on error: ${(err && err.message) || err}`,
      stack: err?.stack
    });
  };

  if ("nodes" in redisOptions) {
    const {nodes, ...clusterOptions} = redisOptions;

    setValue(clusterOptions, "clusterRetryStrategy", retryStrategy);
    setValue(clusterOptions, "redisOptions.reconnectOnError", reconnectOnError);

    connection = new ioredis.Redis.Cluster(nodes, {
      ...clusterOptions,
      lazyConnect: true
    });
  } else if ("sentinels" in redisOptions) {
    const {sentinels, sentinelName = name, ...sentinelsOptions} = redisOptions;

    setValue(sentinelsOptions, "sentinelRetryStrategy", retryStrategy);
    setValue(sentinelsOptions, "redisOptions.reconnectOnError", reconnectOnError);

    connection = new ioredis.Redis({
      name: String(sentinelName),
      sentinels,
      ...sentinelsOptions,
      lazyConnect: true
    });
  } else {
    connection = new ioredis.Redis({
      reconnectOnError,
      ...redisOptions,
      lazyConnect: true
    } as RedisOptions);
  }

  // a client that never connects has to be closed too
  onCreate?.(() => closeConnection(connection));

  try {
    await connection.connect();
  } catch (error) {
    // the caller never gets this connection, and ioredis would keep retrying
    if (connection.status !== "end") {
      connection.disconnect();
    }

    throw error;
  }

  logger().info("Connected to redis database...");

  if (configuration().get("cache") && cache) {
    configuration().set("cache.redisInstance", connection);
    configuration().set("cache.store", ioRedisStore);
  }

  (connection as any).name = name;

  return connection;
}
