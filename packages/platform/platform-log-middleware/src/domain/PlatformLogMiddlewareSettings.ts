import type {RedactHeadersSetting} from "@tsed/core";
import type {DIContext} from "@tsed/di";

export type LoggerRequestFields = ("reqId" | "method" | "url" | "headers" | "body" | "query" | "params" | "duration" | string)[];

export interface PlatformLogMiddlewareSettings {
  /**
   * Fields displayed when a request is logged. Possible values: `reqId`, `method`, `url`, `headers`, `body`, `query`,`params`, `duration`.
   */
  requestFields?: LoggerRequestFields;
  /**
   * Log all incoming request. By default, is true and print the configured `logger.requestFields`.
   */
  logRequest?: boolean;
  /**
   * Log start of all incoming request. By default, is false
   */
  logStart?: boolean;
  /**
   * Log end of all incoming request. By default, is true
   */
  logEnd?: boolean;
  /**
   * Headers replaced by `"[REDACTED]"` in the request logs (case-insensitive). By default: `authorization`,
   * `proxy-authorization`, `cookie`, `set-cookie` and `x-api-key`. Give a list, a function `(key, value, ctx) => value`,
   * or `false` to log all headers.
   */
  redact?: RedactHeadersSetting<DIContext>;
}

declare global {
  namespace TsED {
    interface LoggerConfiguration extends Partial<PlatformLogMiddlewareSettings> {}
  }
}
