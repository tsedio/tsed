import {type FactoryTokenProvider, TokenProvider, constant, injectable} from "@tsed/di";
import {IORedisConfiguration} from "../domain/IORedisConfiguration.js";
import type {Redis} from "ioredis";
import {openConnection} from "./openConnection.js";

export interface CreateConnectionProviderProps {
  token: TokenProvider;
  /**
   * @deprecated use `token` instead of `provide`
   */
  provide?: TokenProvider;
  name?: string;
}

export const IOREDIS_CONNECTIONS = Symbol.for("ioredis:connections");
export type IORedis = Redis & {name: string};

export function registerConnectionProvider({token, provide, name = "default"}: CreateConnectionProviderProps): FactoryTokenProvider<Redis> {
  const closers: (() => Promise<void>)[] = [];

  return injectable(provide || token, {
    connectionName: name,
    // .hooks() comes too late for a connection registered once the injector is loaded
    hooks: {$afterDestroy: () => Promise.all(closers.splice(0).map((close) => close()))}
  })
    .type(IOREDIS_CONNECTIONS)
    .asyncFactory(() => {
      const items = constant<IORedisConfiguration[]>("ioredis", []);
      const item = items.find((item) => item.name === name);

      return item ? openConnection({...item, name}, (close) => closers.push(close)) : ({name} as any);
    })
    .token() as FactoryTokenProvider<Redis>;
}
