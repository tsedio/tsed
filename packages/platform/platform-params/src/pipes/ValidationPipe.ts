import {JsonParameterStore, PipeMethods, compile} from "@tsed/schema";
import {constant, injectMany, injectable} from "@tsed/di";
import {ParamTypes} from "../domain/ParamTypes.js";
import {RequiredValidationError} from "../errors/RequiredValidationError.js";
import {deserialize} from "@tsed/json-mapper";

function cast(value: any, metadata: JsonParameterStore) {
  try {
    return deserialize(value, {
      type: metadata.type
    });
  } catch (er) {
    return value;
  }
}

type ValidateOptions = {schema: any; type: any; collectionType: any};

/**
 * The options given to the validator depend on the parameter only: they are built on its first validation and kept
 * in its metadata. `compile()` never invalidates its own cache, so the schema is the same object as when it was
 * compiled on each call.
 */
function getValidateOptions(metadata: JsonParameterStore): ValidateOptions {
  let options = metadata.get<ValidateOptions | undefined>("validate_opts");

  if (!options) {
    options = {
      schema: compile(metadata, {
        customKeys: true
      }),
      type: metadata.isClass ? metadata.type : undefined,
      collectionType: metadata.collectionType
    };

    metadata.set("validate_opts", options);
  }

  return options;
}

export interface ValidatorServiceMethods {
  readonly name: string;

  validate(value: any, options: any): Promise<any>;
}

export class ValidationPipe implements PipeMethods {
  private validators: Map<string, ValidatorServiceMethods> = new Map();

  constructor() {
    const validators = injectMany<ValidatorServiceMethods>("validator:service");
    const defaultValidator = constant("validators.default");

    validators.length && this.validators.set("default", validators[0]);

    validators.map((service) => {
      this.validators.set(service.name, service);

      if (service.name === defaultValidator) {
        this.validators.set("default", service);
      }
    });
  }

  coerceTypes(value: any, metadata: JsonParameterStore) {
    if (value === undefined) {
      return value;
    }

    // query and path params are sent as text, "null" is how they express null; other sources leave it to the type cast
    if (value === "null" && (metadata.paramType === ParamTypes.QUERY || metadata.paramType === ParamTypes.PATH)) {
      return null;
    }

    if (metadata.isArray) {
      return [].concat(value);
    }

    if (metadata.isPrimitive) {
      return cast(value, metadata);
    }

    return value;
  }

  skip(value: any, metadata: JsonParameterStore) {
    // `any` is emitted as Object, but a single path param is always a string
    return metadata.paramType === ParamTypes.PATH && metadata.type === Object;
  }

  transform(value: any, metadata: JsonParameterStore): Promise<any> {
    if (!this.validators.size) {
      this.checkIsRequired(value, metadata);
      return value;
    }

    if (this.skip(value, metadata)) {
      return value;
    }

    value = this.coerceTypes(value, metadata);

    this.checkIsRequired(value, metadata);

    if (value === undefined) {
      return value;
    }

    // TODO retrieve the right validator from metadata
    const validator = this.validators.get("default");

    if (validator) {
      // a copy on each call: a validator may change the options it receives
      return validator.validate(value, {...getValidateOptions(metadata)});
    }

    return value;
  }

  protected checkIsRequired(value: any, metadata: JsonParameterStore) {
    if (metadata.isRequired(value)) {
      throw RequiredValidationError.from(metadata);
    }

    return true;
  }
}

injectable(ValidationPipe).type("validator");
