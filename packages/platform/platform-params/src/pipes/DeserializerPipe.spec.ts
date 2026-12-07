import {BodyParams} from "../decorators/bodyParams.js";
import {DeserializerPipe} from "./DeserializerPipe.js";
import {JsonParameterStore} from "@tsed/schema";
import {PlatformTest} from "@tsed/platform-http/testing";
import {QueryParams} from "../decorators/queryParams.js";
import {PathParams} from "../decorators/pathParams.js";
import {getJsonMapperTypes, JsonDeserializer, PrimitiveMapper} from "@tsed/json-mapper";
import {UseDeserialization} from "../decorators/useDeserialization.js";

describe("DeserializerPipe", () => {
  beforeEach(PlatformTest.create);
  afterEach(PlatformTest.reset);
  it("should transform an object to a model", async () => {
    const pipe = await PlatformTest.get<DeserializerPipe>(DeserializerPipe);

    class Test {
      test(@BodyParams(String) input: string[]) {}
    }

    const param = JsonParameterStore.get(Test, "test", 0);

    // WHEN
    const result = pipe.transform(["test"], param);

    expect(result).toEqual(["test"]);
  });
  it("should transform an object to a model (Query)", async () => {
    const pipe = await PlatformTest.get<DeserializerPipe>(DeserializerPipe);

    class Test {
      test(@QueryParams("test", String) input: string[]) {}
    }

    const param = JsonParameterStore.get(Test, "test", 0);

    // WHEN
    const result = pipe.transform(["test"], param);

    expect(result).toEqual(["test"]);
  });
  describe("primitive value already of its type", () => {
    class Model {}

    class Test {
      test(
        @PathParams("id") id: number,
        @QueryParams("name") name: string,
        @QueryParams("active") active: boolean,
        @QueryParams("ids", Number) ids: number[],
        @BodyParams() model: Model
      ) {}
    }

    async function transform(value: any, index: number) {
      const pipe = await PlatformTest.get<DeserializerPipe>(DeserializerPipe);

      return pipe.transform(value, JsonParameterStore.get(Test, "test", index));
    }

    it("should return a number, a string and a boolean unchanged", async () => {
      expect(await transform(42, 0)).toBe(42);
      expect(await transform(-0, 0)).toBe(-0);
      expect(await transform("abc", 1)).toBe("abc");
      expect(await transform(true, 2)).toBe(true);
      expect(await transform(false, 2)).toBe(false);
    });
    it("should not call the deserializer for a value already of its type", async () => {
      const map = vi.spyOn(JsonDeserializer.prototype, "map");

      try {
        await transform(42, 0);
        await transform("abc", 1);
        await transform(true, 2);

        expect(map).not.toHaveBeenCalled();

        await transform("42", 0);

        expect(map).toHaveBeenCalledTimes(1);
      } finally {
        map.mockRestore();
      }
    });
    it("should follow the deserializer options that change the mapping", async () => {
      class WithOptions {
        // applied after @PathParams(), which registers its own deserializer options
        test(@UseDeserialization({store: undefined, type: String}) @PathParams("id") id: number) {}
      }

      const pipe = await PlatformTest.get<DeserializerPipe>(DeserializerPipe);

      expect(pipe.transform(42, JsonParameterStore.get(WithOptions, "test", 0))).toBe("42");
    });
    it("should cast a raw value", async () => {
      expect(await transform("42", 0)).toBe(42);
      expect(await transform(42, 1)).toBe("42");
      expect(await transform("true", 2)).toBe(true);
    });
    it("should throw on NaN for a number parameter", async () => {
      await expect(transform(NaN, 0)).rejects.toThrow("Expression value is not a number.");
    });
    it("should deserialize a collection and a model", async () => {
      expect(await transform([1, "2"], 3)).toEqual([1, 2]);
      expect(await transform({}, 4)).toBeInstanceOf(Model);
    });
    it("should use a mapper registered for the type", async () => {
      const types = getJsonMapperTypes();
      const builtin = types.get(Number)!;

      types.set(Number, {serialize: (value: any) => value, deserialize: (value: any) => value * 2});

      try {
        expect(await transform(42, 0)).toBe(84);
      } finally {
        types.set(Number, builtin);
      }

      expect(await transform(42, 0)).toBe(42);
    });
    it("should use a conversion method replaced on the registered mapper", async () => {
      const mapper: any = getJsonMapperTypes().get(Number)!;

      mapper.Number = (value: any) => +value + 1;

      try {
        expect(await transform(42, 0)).toBe(43);
      } finally {
        delete mapper.Number;
      }

      expect(await transform(42, 0)).toBe(42);
    });
    it("should use a conversion method replaced on the PrimitiveMapper prototype", async () => {
      const proto: any = PrimitiveMapper.prototype;
      const original = proto.Number;

      proto.Number = (value: any) => +value + 1;

      try {
        expect(await transform(42, 0)).toBe(43);
      } finally {
        proto.Number = original;
      }

      expect(await transform(42, 0)).toBe(42);
    });
  });
});
