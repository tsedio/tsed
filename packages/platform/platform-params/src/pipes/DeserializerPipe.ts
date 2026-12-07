import {JsonParameterStore, PipeMethods} from "@tsed/schema";
import {deserialize, getJsonMapperTypes, PrimitiveMapper} from "@tsed/json-mapper";
import {injectable} from "@tsed/di";

/**
 * The primitive types whose built-in conversion returns a value already of that type unchanged
 * (`+data`, `"" + data`, the boolean itself), by the `typeof` of such a value.
 */
const PRIMITIVE_TYPES = new Map<unknown, string>([
  [Number, "number"],
  [String, "string"],
  [Boolean, "boolean"]
]);

/**
 * The methods of the built-in mapper, read once: a method replaced on its prototype later is not one of them.
 */
// the conversion methods are protected: read them through `any`
const builtin: any = PrimitiveMapper.prototype;
const BUILTIN_METHODS: Record<string, unknown> = {
  Number: builtin.Number,
  String: builtin.String,
  Boolean: builtin.Boolean,
  deserialize: builtin.deserialize
};

/**
 * Whether `deserialize()` would return the value unchanged. It runs on every call, so a mapper registered for the
 * type, or a method replaced on the built-in mapper or its prototype, between two requests is followed.
 *
 * `ValidationPipe` already casts a primitive parameter: without this check, the value was deserialized a second time.
 */
function isAlreadyDeserialized(value: any, param: JsonParameterStore) {
  if (param.collectionType) {
    return false;
  }

  const type = param.getBestType();
  const kind = PRIMITIVE_TYPES.get(type);

  // NaN: the Number conversion throws a CastError
  if (kind === undefined || typeof value !== kind || value !== value) {
    return false;
  }

  const mapper: any = getJsonMapperTypes().get(type);

  if (!mapper) {
    return false;
  }

  // read before comparing: a comparison with the class would narrow `mapper` to PrimitiveMapper
  const name: string = type.name;
  const {constructor, deserialize: deserializeMethod} = mapper;
  const conversion = mapper[name];

  return constructor === PrimitiveMapper && conversion === BUILTIN_METHODS[name] && deserializeMethod === BUILTIN_METHODS.deserialize;
}

export class DeserializerPipe implements PipeMethods {
  transform(value: any, param: JsonParameterStore) {
    if (isAlreadyDeserialized(value, param)) {
      return value;
    }

    return deserialize(value, {
      useAlias: true,
      store: param,
      ...(param.store.get(DeserializerPipe) || {})
    });
  }
}

injectable(DeserializerPipe);
