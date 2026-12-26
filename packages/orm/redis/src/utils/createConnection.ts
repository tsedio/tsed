import {setTimeout} from "node:timers/promises";
import {type RedisClientType, type RedisClusterType, createClient, createCluster} from "redis";
import {configuration, injector, logger} from "@tsed/di";
import {RedisConfiguration} from "../domain/RedisConfiguration.js";
import {redisStore} from "../domain/RedisStore.js";

type RedisConnection = RedisClientType | RedisClusterType<any, any>;

const CLOSE_TIMEOUT = 2000;

function getClients(connection: RedisConnection) {
  if (!("masters" in connection)) {
    return [connection];
  }

  const {masters, replicas, pubSubNode} = connection;

  return [...masters, ...replicas, ...masters.map(({pubSub}) => pubSub), pubSubNode].flatMap((node) => node?.client || []);
}

async function closeConnection(connection: RedisConnection) {
  const clients = getClients(connection);

  // quit() can stay pending forever on a client that is not ready
  clients
    .filter((client) => client.isOpen && !client.isReady)
    .forEach((client) => {
      client.destroy();
      // redis 6.3.0 and older can still complete a connection attempt
      client.once("ready", () => client.unref());
    });

  if (connection.isOpen) {
    const timer = new AbortController();

    try {
      await Promise.race([
        connection.quit(),
        setTimeout(CLOSE_TIMEOUT, undefined, {signal: timer.signal}).then(() => {
          throw new Error("Redis did not answer quit");
        })
      ]);
    } catch (error) {
      logger().warn({event: "REDIS_CLOSE_ERROR", error});
    } finally {
      timer.abort();
      // destroy() refuses a client that is already quitting
      clients.forEach((client) => client.unref());
    }
  }
}

export async function createConnection(config: RedisConfiguration) {
  const {name, cache, ...redisOptions} = config;

  const retryStrategy = (times: number) => {
    logger().fatal({event: "REDIS_ERROR", message: `Redis is not responding - Retry count: ${times}`});
    return 2000;
  };

  let connection: RedisConnection;

  const reconnectOnError = (err: any) => {
    logger().fatal({
      event: "REDIS_ERROR",
      message: `Redis - Reconnect on error: ${(err && err.message) || err}`,
      stack: err?.stack
    });
  };

  if ("nodes" in redisOptions) {
    const {nodes, ...clusterOptions} = redisOptions as any;

    connection = createCluster({
      rootNodes: nodes,
      ...clusterOptions
    } as any) as RedisClusterType<any, any>;
  } else {
    connection = createClient({
      ...redisOptions,
      socket: {
        reconnectStrategy: retryStrategy,
        ...(redisOptions as any).socket
      }
    } as any) as RedisClientType;

    (connection as any).on?.("error", reconnectOnError);
  }

  // direct calls do not go through registerConnectionProvider(), and a client that never connects has to be closed too
  const token = Symbol("redis:connection");
  injector().add(token, {useValue: connection, hooks: {$afterDestroy: closeConnection}});
  injector().invoke(token);

  await connection.connect();

  if (connection.isOpen === false) {
    // the injector was destroyed in the meantime
    getClients(connection).forEach((client) => (client.isOpen ? client.destroy() : client.unref()));
    throw new Error("Connection is closed.");
  }

  logger().info("Connected to redis database...");

  if (configuration().get("cache") && cache) {
    configuration().set("cache.redisInstance", connection);
    configuration().set("cache.store", redisStore);
  }

  (connection as any).name = name;

  return connection;
}
