import {JsonMapperCtx, JsonMapperMethods} from "../interfaces/JsonMapperMethods.js";
import {JsonMapper} from "../decorators/jsonMapper.js";
import {nameOf} from "@tsed/core";

function isNullish(data: any) {
  return data === null || data === "null";
}

/**
 * Error thrown when a primitive conversion cannot be performed safely.
 */
export class CastError extends Error {
  name = "CAST_ERROR";

  constructor(message: string) {
    super(`Cast error. ${message}`);
  }
}

/**
 * Mapper for the `String`, `Number`, `BigInt` and `Boolean` types.
 * @jsonmapper
 * @component
 */
@JsonMapper(String, Number, Boolean, BigInt)
export class PrimitiveMapper implements JsonMapperMethods {
  deserialize<T>(data: any, ctx: JsonMapperCtx): string | number | boolean | void | null | BigInt {
    return (this as any)[nameOf(ctx.type)] ? (this as any)[nameOf(ctx.type)](data, ctx, true) : undefined;
  }

  serialize(object: string | number | boolean | BigInt, ctx: JsonMapperCtx): string | number | boolean | BigInt {
    const name = nameOf(ctx?.type);

    // inline typeof on purpose: hot path for every primitive value, cheaper than calling isObject()
    return (this as any)[name] && typeof object !== "object" ? (this as any)[name](object, ctx) : object;
  }

  protected String(data: any) {
    return data === null ? null : "" + data;
  }

  /**
   * `strict` is given by the deserializer only: a request value that is not a boolean throws a `CastError`, a response
   * value is converted as before.
   */
  protected Boolean(data: any, ctx?: JsonMapperCtx, strict = false) {
    if (data === "true" || data === "1" || data === true) return true;
    if (data === "false" || data === "0" || data === false) return false;
    if (isNullish(data)) return null;
    if (data === undefined) return undefined;
    // any other string ("no", "off", "False", "") is not a boolean: let the validator reject the raw value
    if (strict && typeof data === "string") throw new CastError("Expression value is not a boolean.");

    return !!data;
  }

  /**
   * `strict`: see `Boolean()`.
   */
  protected Number(data: any, ctx?: JsonMapperCtx, strict = false) {
    if (isNullish(data)) return null;
    if (data === undefined) return data;
    // +"" and +" " are 0: a blank string must not pass @Required() as a number
    if (strict && typeof data === "string" && data.trim() === "") throw new CastError("Expression value is not a number.");

    const n = +data;

    if (isNaN(n)) {
      throw new CastError("Expression value is not a number.");
    }

    return n;
  }

  protected BigInt(data: any) {
    if (isNullish(data)) return null;

    return BigInt(data);
  }
}
