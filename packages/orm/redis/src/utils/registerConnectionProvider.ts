import {type FactoryTokenProvider, TokenProvider, constant, injectable} from "@tsed/di";
import type {RedisClientType, RedisClusterType} from "redis";
import {RedisConfiguration} from "../domain/RedisConfiguration.js";
import {openConnection} from "./openConnection.js";

export interface CreateConnectionProviderProps {
  token: TokenProvider;
  /**
   * @deprecated use `token` instead of `provide`
   */
  provide?: TokenProvider;
  name?: string;
}

export const REDIS_CONNECTIONS = Symbol.for("redis:connections");
export type RedisConnection = (RedisClientType | RedisClusterType<any, any>) & {name: string};

export function registerConnectionProvider({
  token,
  name = "default"
}: CreateConnectionProviderProps): FactoryTokenProvider<RedisConnection> {
  const closers: (() => Promise<void>)[] = [];

  return injectable(token, {
    connectionName: name,
    // .hooks() comes too late for a connection registered once the injector is loaded
    hooks: {$afterDestroy: () => Promise.all(closers.splice(0).map((close) => close()))}
  })
    .type(REDIS_CONNECTIONS)
    .asyncFactory(async () => {
      const items = constant<RedisConfiguration[]>("redis", []);
      const item = items.find((item) => item.name === name);

      return item
        ? openConnection({...item, name}, (close) => closers.push(close)).then((connection) => {
            (connection as any).name = name;
            return connection;
          })
        : ({name} as any);
    })
    .token() as FactoryTokenProvider<RedisConnection>;
}
