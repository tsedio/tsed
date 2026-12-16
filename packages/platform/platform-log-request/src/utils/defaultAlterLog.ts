import {DEFAULT_REDACTED_HEADERS, redactHeaders} from "@tsed/core";
import {constant, type DIContext} from "@tsed/di";

import type {RedactSetting} from "../domain/PlatformLogRequestSettings.js";

/**
 * Default `alterLog`: adds the request `method`, `url` and `route`, and on levels other than `info` the `headers`
 * (redacted with the `logger.redact` setting), `body`, `query` and `params`. Fields already set on the log entry are
 * kept as is, so a caller can log its own (already redacted) `headers` or `params`.
 *
 * @param redact The redaction setting. By default, read from `logger.redact` on each call.
 */
export function defaultAlterLog(
  level: string,
  obj: Record<string, unknown>,
  ctx: DIContext,
  redact: RedactSetting = constant<RedactSetting>("logger.redact", DEFAULT_REDACTED_HEADERS)
) {
  const minimalLog = {
    method: ctx.request.method,
    url: ctx.request.url,
    route: ctx.request.route || ctx.request.url,
    ...obj
  };

  if (level === "info") {
    return minimalLog;
  }

  return {
    ...minimalLog,
    headers: redactHeaders(ctx.request.headers, redact, ctx),
    body: ctx.request.body,
    query: ctx.request.query,
    params: ctx.request.params,
    ...obj
  };
}
