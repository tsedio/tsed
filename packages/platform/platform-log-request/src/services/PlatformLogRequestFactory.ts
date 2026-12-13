import {DEFAULT_REDACTED_HEADERS} from "@tsed/core";
import {type BaseContext, constant, injectable} from "@tsed/di";

import type {RedactSetting} from "../domain/PlatformLogRequestSettings.js";
import {defaultAlterLog} from "../utils/defaultAlterLog.js";
import {defaultLogResponse} from "../utils/defaultLogResponse.js";

function factory() {
  const settings = constant<TsED.LoggerConfiguration>("logger", {});
  const {logRequest = true, redact = DEFAULT_REDACTED_HEADERS as RedactSetting, onLogResponse = defaultLogResponse} = settings;
  // `redact` is read once at startup, and a list is frozen (on a copy) so that its lookup set is cached
  const redactSetting = Array.isArray(redact) ? Object.freeze([...redact]) : redact;
  const alterLog = settings.alterLog ?? ((level, obj, ctx) => defaultAlterLog(level, obj, ctx, redactSetting));

  return logRequest
    ? {
        alterLog,
        onLogResponse
      }
    : null;
}

export type PlatformLogRequestFactory = ReturnType<typeof factory>;

export const PlatformLogRequestFactory = injectable(Symbol.for("PLATFORM:LOGGER:REQUEST"))
  .factory(factory)
  .hooks({
    $onRequest(instance: ReturnType<typeof factory>, ...args: unknown[]) {
      const $ctx = args[0] as BaseContext;

      if (instance) {
        $ctx.logger.alterLog((obj: any, level) => instance.alterLog(level, obj, $ctx));
        $ctx.logStarted = true;
      }
    },
    $onResponse(instance: ReturnType<typeof factory>, ...args: unknown[]) {
      const $ctx = args[0] as BaseContext;

      if (instance && $ctx.logStarted) {
        instance.onLogResponse($ctx);
      }
    }
  })
  .token();
