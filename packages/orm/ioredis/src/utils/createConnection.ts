import {IORedisConfiguration} from "../domain/IORedisConfiguration.js";
import {openConnection} from "./openConnection.js";

export function createConnection(config: IORedisConfiguration) {
  return openConnection(config);
}
