import {RedisConfiguration} from "../domain/RedisConfiguration.js";
import {openConnection} from "./openConnection.js";

export function createConnection(config: RedisConfiguration) {
  return openConnection(config);
}
