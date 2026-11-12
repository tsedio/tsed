import {
  AllOf,
  AnyOf,
  CollectionOf,
  Integer,
  JsonParameterStore,
  OneOf,
  Post,
  Property,
  Required,
  SpecTypes,
  compile,
  getSpec
} from "@tsed/schema";
import {BodyParams} from "../decorators/bodyParams.js";
import {PathParams} from "../decorators/pathParams.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {QueryParams} from "../decorators/queryParams.js";
import {ValidationPipe} from "./ValidationPipe.js";
import {catchAsyncError} from "@tsed/core";

describe("ValidationPipe", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());

  it("should return value (Body)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Test {
      @Post("/")
      test(@BodyParams(String) type: string[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    items: {
                      type: "string"
                    },
                    type: "array"
                  }
                }
              },
              required: false
            },
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });
    expect(result).toEqual("value");
  });
  it("should return value (Body with array param)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Test {
      @Post("/")
      test(@BodyParams() type: any[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toMatchInlineSnapshot(`
      {
        "paths": {
          "/": {
            "post": {
              "operationId": "testTest",
              "parameters": [],
              "requestBody": {
                "content": {
                  "application/json": {
                    "schema": {
                      "items": {
                        "nullable": true,
                        "oneOf": [
                          {
                            "multipleOf": 1,
                            "type": "integer",
                          },
                          {
                            "type": "number",
                          },
                          {
                            "type": "string",
                          },
                          {
                            "type": "boolean",
                          },
                          {
                            "items": {},
                            "type": "array",
                          },
                          {
                            "type": "object",
                          },
                        ],
                      },
                      "type": "array",
                    },
                  },
                },
                "required": false,
              },
              "responses": {
                "200": {
                  "description": "Success",
                },
              },
              "tags": [
                "Test",
              ],
            },
          },
        },
        "tags": [
          {
            "name": "Test",
          },
        ],
      }
    `);
    expect(result).toEqual("value");
  });
  it("should return value (Body with array oneOf)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Model {
      @Property()
      id: string;
    }

    class Model2 {
      @Property()
      id: string;
    }

    class Test {
      @Post("/")
      test(@BodyParams() @OneOf(Model, Model2) type: any[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      components: {
        schemas: {
          Model: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          },
          Model2: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          }
        }
      },
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    items: {
                      oneOf: [
                        {
                          $ref: "#/components/schemas/Model"
                        },
                        {
                          $ref: "#/components/schemas/Model2"
                        }
                      ]
                    },
                    type: "array"
                  }
                }
              },
              required: false
            },
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });
    expect(result).toEqual("value");
  });
  it("should return value (Body with array anyOf)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Model {
      @Property()
      id: string;
    }

    class Model2 {
      @Property()
      id: string;
    }

    class Test {
      @Post("/")
      test(@BodyParams() @AnyOf(Model, Model2) type: any[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      components: {
        schemas: {
          Model: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          },
          Model2: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          }
        }
      },
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    items: {
                      anyOf: [
                        {
                          $ref: "#/components/schemas/Model"
                        },
                        {
                          $ref: "#/components/schemas/Model2"
                        }
                      ]
                    },
                    type: "array"
                  }
                }
              },
              required: false
            },
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });
    expect(result).toEqual("value");
  });
  it("should return value (Body with array allOf)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Model {
      @Property()
      id: string;
    }

    class Model2 {
      @Property()
      id: string;
    }

    class Test {
      @Post("/")
      test(@BodyParams() @AllOf(Model, Model2) type: any[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      components: {
        schemas: {
          Model: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          },
          Model2: {
            properties: {
              id: {
                type: "string"
              }
            },
            type: "object"
          }
        }
      },
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [],
            requestBody: {
              content: {
                "application/json": {
                  schema: {
                    items: {
                      allOf: [
                        {
                          $ref: "#/components/schemas/Model"
                        },
                        {
                          $ref: "#/components/schemas/Model2"
                        }
                      ]
                    },
                    type: "array"
                  }
                }
              },
              required: false
            },
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });
    expect(result).toEqual("value");
  });
  it("should skip validation for array path params", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = {
      validate: vi.fn().mockImplementation((o) => o)
    };

    class Test {
      @Post("/")
      test(@PathParams() type: Object) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);
    const result = await validator.transform("value", param);

    // THEN
    // @ts-ignore
    expect(validator.validator.validate).not.toHaveBeenCalled();
    expect(result).toEqual("value");
  });
  it("should return value (Query required)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Test {
      @Post("/")
      test(@QueryParams("test") @Required() @CollectionOf(String) type: string[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform(["test"], param);

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [
              {
                in: "query",
                name: "test",
                required: true,
                schema: {
                  items: {
                    type: "string"
                  },
                  type: "array"
                }
              }
            ],
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });

    expect(result).toEqual(["test"]);
  });
  it("should throw an error (Query required)", async () => {
    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    // @ts-ignore
    validator.validator = undefined;

    class Test {
      @Post("/")
      test(@QueryParams("test") @Required() @CollectionOf(String) type: string[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await catchAsyncError(() => validator.transform(undefined, param));

    // THEN
    expect(getSpec(Test, {specType: SpecTypes.OPENAPI})).toEqual({
      paths: {
        "/": {
          post: {
            operationId: "testTest",
            parameters: [
              {
                in: "query",
                name: "test",
                required: true,
                schema: {
                  items: {
                    type: "string"
                  },
                  type: "array"
                }
              }
            ],
            responses: {
              "200": {
                description: "Success"
              }
            },
            tags: ["Test"]
          }
        }
      },
      tags: [
        {
          name: "Test"
        }
      ]
    });

    expect(result.message).toEqual("It should have required parameter 'test'");
  });
  it("should cast data if it's possible", async () => {
    const defaultValidator = {
      validate: vi.fn().mockResolvedValue("1")
    };

    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);

    (validator as any).validators.set("default", defaultValidator);

    class Test {
      @Post("/")
      test(@QueryParams("test") @Required() type: string) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform(1, param);

    // THEN
    expect(result).toEqual("1");
    expect(defaultValidator.validate).toHaveBeenCalledWith("1", {
      collectionType: undefined,
      schema: {type: "string", minLength: 1}
    });
  });
  it("should cast string to array", async () => {
    const defaultValidator = {
      validate: vi.fn().mockImplementation((o) => o)
    };

    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);

    (validator as any).validators.set("default", defaultValidator);

    class Test {
      @Post("/")
      test(@QueryParams("test") @Required() type: string[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform(1, param);

    // THEN
    expect(result).toEqual([1]);
    expect(defaultValidator.validate).toHaveBeenCalledWith([1], expect.any(Object));
  });
  it("shouldn't cast object", async () => {
    const defaultValidator = {
      validate: vi.fn().mockImplementation((o) => o)
    };

    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);

    (validator as any).validators.set("default", defaultValidator);

    class Test {
      @Post("/")
      test(@QueryParams("test") @Required() type: any) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform({}, param);

    // THEN
    expect(result).toEqual({});
    expect(defaultValidator.validate).toHaveBeenCalledWith({}, expect.any(Object));
  });
  it("should cast null string to null", async () => {
    const defaultValidator = {
      validate: vi.fn().mockImplementation((o) => o)
    };

    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);

    (validator as any).validators.set("default", defaultValidator);

    class Test {
      @Post("/")
      test(@QueryParams("test") type: string[]) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform("null", param);

    // THEN
    expect(result).toEqual(null);
    expect(defaultValidator.validate).toHaveBeenCalledWith(null, expect.any(Object));
  });
  it("should not process undefined value", async () => {
    const defaultValidator = {
      validate: vi.fn().mockImplementation((o) => o)
    };

    const validator = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);

    (validator as any).validators.set("default", defaultValidator);

    class Test {
      @Post("/")
      test(@QueryParams("test") type: string) {}
    }

    // WHEN
    const param = JsonParameterStore.get(Test, "test", 0);

    const result: any = await validator.transform(undefined, param);

    // THEN
    expect(result).toEqual(undefined);
    expect(defaultValidator.validate).not.toHaveBeenCalled();
  });
  describe("validation options", () => {
    async function setup() {
      const pipe = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
      const calls: any[] = [];
      const validator = {
        name: "fake",
        validate: vi.fn(async (value: any, options: any) => {
          calls.push({...options});
          options.schema = "mutated";
          options.type = "mutated";

          return value;
        })
      };

      (pipe as any).validators.set("default", validator);

      class Model {
        @Property()
        name: string;
      }

      class Test {
        @Post("/")
        test(@QueryParams("id") @Integer() id: number, @BodyParams() @Required() model: Model) {}
      }

      return {pipe, validator, calls, Test, Model};
    }

    it("should give the validator a new options object holding the same schema on each call", async () => {
      const {pipe, validator, calls, Test} = await setup();
      const param = JsonParameterStore.get(Test, "test", 0);

      await pipe.transform("1", param);
      await pipe.transform("2", param);

      expect(validator.validate).toHaveBeenCalledTimes(2);
      const [first, second] = validator.validate.mock.calls.map(([, options]) => options);

      expect(first).not.toBe(second);
      expect(calls[0].schema).toBe(calls[1].schema);
      expect(calls[0]).toEqual({schema: compile(param, {customKeys: true}), type: undefined, collectionType: undefined});
      expect(calls[0].schema).toBe(compile(param, {customKeys: true}));
    });
    it("should give the type of a class parameter", async () => {
      const {pipe, calls, Test, Model} = await setup();
      const param = JsonParameterStore.get(Test, "test", 1);

      await pipe.transform({name: "name"}, param);
      await pipe.transform({name: "name"}, param);

      expect(calls[1].type).toBe(Model);
      expect(calls[1].schema).toBe(compile(param, {customKeys: true}));
    });
  });
});

describe("ValidationPipe with a validator service", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());

  class ValidationTest {
    @Post("/")
    test(@BodyParams() body: string) {}
  }

  it("should call validateValue() and return its value without a promise when the validator has it", async () => {
    const pipe = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    const validator = {name: "fake", validate: vi.fn(), validateValue: vi.fn((value: any, _options: any) => value)};
    (pipe as any).validators.set("default", validator);

    const param = JsonParameterStore.get(ValidationTest, "test", 0);
    const result = pipe.transform("value", param);

    expect(result).toEqual("value");
    expect(validator.validate).not.toHaveBeenCalled();
    expect(validator.validateValue).toHaveBeenCalledWith("value", expect.objectContaining({schema: expect.any(Object)}));
  });

  it("should call validate() for a validator without validateValue()", async () => {
    const pipe = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    const validator = {name: "legacy", validate: vi.fn(async (value: any) => `${value}!`)};
    (pipe as any).validators.set("default", validator);

    const param = JsonParameterStore.get(ValidationTest, "test", 0);

    expect(await pipe.transform("value", param)).toEqual("value!");
  });

  it("should compile the schema of a parameter once", async () => {
    const pipe = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
    const validator = {name: "fake", validate: vi.fn(), validateValue: vi.fn((value: any, _options: any) => value)};
    (pipe as any).validators.set("default", validator);

    const param = JsonParameterStore.get(ValidationTest, "test", 0);

    pipe.transform("a", param);
    pipe.transform("b", param);

    const [[, first], [, second]] = validator.validateValue.mock.calls as [any, any][];
    expect(first.schema).toBe(second.schema);
  });
});
