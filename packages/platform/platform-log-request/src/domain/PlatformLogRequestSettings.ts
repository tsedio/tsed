import type {RedactHeadersSetting} from "@tsed/core";
import type {DIContext} from "@tsed/di";

export type AlterLogCallback = (
  level: "debug" | "info" | "warn" | "error" | "all",
  obj: Record<string, unknown>,
  ctx: DIContext
) => Record<string, unknown>;

/**
 * Headers to redact in the request logs: a list of header names (case-insensitive), a function
 * `(key, value, ctx) => value` that returns the value to log, or `false` to log the headers as is.
 */
export type RedactSetting = RedactHeadersSetting<DIContext>;

export interface PlatformLogRequestSettings {
  /**
   * Log all incoming requests. By default, true.
   */
  logRequest?: boolean;
  /**
   * A function to alter the log object before it's logged.
   */
  alterLog?: AlterLogCallback;
  /**
   * Headers replaced by `"[REDACTED]"` by the default `alterLog`. By default: `authorization`, `proxy-authorization`,
   * `cookie`, `set-cookie` and `x-api-key`. Give a list, a function `(key, value, ctx) => value`, or `false` to log all headers.
   * Only used by `defaultAlterLog`: a custom `alterLog` must call `defaultAlterLog` or `redactHeaders` itself.
   */
  redact?: RedactSetting;
  /**
   * A function to log the server response.
   */
  onLogResponse?: ($ctx: DIContext) => void;
}

declare global {
  namespace TsED {
    interface LoggerConfiguration extends Partial<PlatformLogRequestSettings> {}
  }
}
