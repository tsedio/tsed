import {AdditionalProperties, CollectionOf, Property} from "@tsed/schema";

import {CastError, PrimitiveMapper} from "../components/PrimitiveMapper.js";
import {JsonDeserializer} from "./JsonDeserializer.js";
import {getJsonMapperTypes} from "./JsonMapperTypesContainer.js";
import {JsonSerializer} from "./JsonSerializer.js";

class Item {
  @Property()
  label: string;

  @Property()
  count: number;

  @Property()
  at: Date;

  @Property()
  extra: any;

  @CollectionOf(String)
  tags: string[];
}

const at = "2022-10-02T00:00:00.000Z";

function item() {
  return Object.assign(new Item(), {label: "a", count: 1, at: new Date(at), extra: {x: 1}, tags: ["t"]});
}

function rawItem() {
  return {label: "a", count: "1", at, extra: {x: 1}, tags: ["t"]};
}

function objectID(value: string) {
  return {_bsontype: "ObjectId", toString: () => value};
}

function typesWith(model: any, mapper: any) {
  return new Map<any, any>(getJsonMapperTypes()).set(model, mapper);
}

describe("JsonMapper direct type mapper calls", () => {
  describe.each([
    ["JsonSerializer", () => new JsonSerializer(), item],
    ["JsonDeserializer", () => new JsonDeserializer(), rawItem]
  ] as const)("%s", (_, create, input) => {
    it("should map the built-in types as before", () => {
      const mapper = create();

      expect(mapper.map(input(), {type: Item})).toEqual(mapper.map(input(), {type: Item}));
      expect(mapper.map(input(), {type: Item})).toMatchObject({label: "a", count: 1, extra: {x: 1}, tags: ["t"]});
    });

    it("should give the same options to a custom String mapper", () => {
      const mapper = create();
      const contexts: any[] = [];
      const custom = {
        serialize: (value: any, ctx: any) => (contexts.push(ctx), `s:${value}`),
        deserialize: (value: any, ctx: any) => (contexts.push(ctx), `d:${value}`)
      };
      const types = typesWith(String, custom);

      const result = mapper.map(input(), {type: Item, types, custom: "option"} as any);

      expect(result.label).toMatch(/^[sd]:a$/);
      expect(result.tags).toEqual([expect.stringMatching(/^[sd]:t$/)]);
      expect(contexts[0]).toMatchObject({type: String, custom: "option"});
      expect(contexts[0].self).toEqual(input());
    });

    it("should call a custom String mapper registered after a first mapping", () => {
      const mapper = create();

      expect(mapper.map(input(), {type: Item}).label).toEqual("a");

      const types = typesWith(String, {serialize: () => "custom", deserialize: () => "custom"});

      expect(mapper.map(input(), {type: Item, types}).label).toEqual("custom");
      expect(mapper.map(input(), {type: Item}).label).toEqual("a");
    });

    it("should call a subclass of PrimitiveMapper", () => {
      class UpperMapper extends PrimitiveMapper {
        protected String(data: any) {
          return String(data).toUpperCase();
        }
      }

      const mapper = create();

      expect(mapper.map(input(), {type: Item, types: typesWith(String, new UpperMapper())}).label).toEqual("A");
    });

    it("should map an ObjectID to its string", () => {
      const mapper = create();

      expect(mapper.map({...input(), label: objectID("5f1"), extra: objectID("5f2")}, {type: Item})).toMatchObject({
        label: "5f1",
        extra: "5f2"
      });
    });

    it("should follow a type mapper added or removed on the compiler after a first mapping", () => {
      const mapper = create();

      mapper.map(input(), {type: Item});
      mapper.addTypeMapper(Array, (value: any) => `array:${value.length}`);

      expect(mapper.map(input(), {type: Item}).tags).toEqual("array:1");

      mapper.removeTypeMapper(Array);

      expect(() => mapper.map(input(), {type: Item})).toThrow(TypeError);
    });

    it("should use a mapper table replaced on the compiler, before or after a first mapping", () => {
      const replacedFirst: any = create();
      replacedFirst.mappers = {...replacedFirst.mappers, Array: () => "replaced"};

      expect(replacedFirst.map(input(), {type: Item}).tags).toEqual("replaced");

      const replacedAfter: any = create();
      replacedAfter.map(input(), {type: Item});
      replacedAfter.mappers = {...replacedAfter.mappers, Array: () => "replaced"};

      expect(replacedAfter.map(input(), {type: Item}).tags).toEqual("replaced");
    });

    it("should read the ObjectID marker of a value once", () => {
      const mapper = create();
      let reads = 0;
      const value = {
        get _bsontype() {
          return reads++ === 0 ? "ObjectId" : undefined;
        },
        toString: () => "42"
      };

      expect(mapper.map({...input(), count: value}, {type: Item}).count).toEqual("42");
      expect(reads).toEqual(1);
    });

    it("should use a mapper replaced while the ObjectID marker is read", () => {
      const mapper: any = create();
      mapper.map(input(), {type: Item});

      const value = {
        get _bsontype() {
          mapper.mappers.String = () => "replaced";
          return undefined;
        }
      };

      expect(mapper.map({...input(), label: value}, {type: Item}).label).toEqual("replaced");
    });

    it("should call a mapper written directly in the mapper table", () => {
      const mapper: any = create();

      mapper.map(input(), {type: Item});
      mapper.mappers.Object = () => "object";

      expect(mapper.map(input(), {type: Item}).extra).toEqual("object");
    });
  });

  it("should throw the same CastError for NaN", () => {
    const deserializer = new JsonDeserializer();

    expect(() => deserializer.map({...rawItem(), count: NaN}, {type: Item})).toThrow(CastError);
    expect(() => deserializer.map({...rawItem(), count: "abc"}, {type: Item})).toThrow(CastError);
  });

  it("should read a typed additional property once", () => {
    @AdditionalProperties(Number)
    class Prices {
      @Property()
      label: string;
    }

    let reads = 0;
    const raw = {
      label: "a",
      get price() {
        return String(++reads);
      }
    };

    expect(new JsonDeserializer().map(raw, {type: Prices, additionalProperties: true} as any)).toEqual(
      Object.assign(new Prices(), {label: "a", price: 1})
    );
    expect(reads).toEqual(1);
  });

  it("should map a value by its own type when the type mapper id is empty", () => {
    // an anonymous class has an empty name: execMapper() falls back to the type of the value
    const Anonymous = (() => class {})();

    class Holder {
      @Property(Anonymous)
      value: any;
    }

    const deserializer = new JsonDeserializer();
    const serializer = new JsonSerializer();

    deserializer.addTypeMapper(Anonymous, () => "custom");
    serializer.addTypeMapper(Anonymous, () => "custom");

    expect(deserializer.map({value: "raw"}, {type: Holder}).value).toEqual("raw");
    expect(serializer.map(Object.assign(new Holder(), {value: "raw"}), {type: Holder}).value).toEqual("raw");
  });

  it("should keep the last of two type mappers sharing the name Date", () => {
    const serializer = new JsonSerializer();
    const types = new Map<any, any>(getJsonMapperTypes())
      .set(Date, {serialize: () => "date"})
      .set("Date", {serialize: () => "string date"});

    expect(serializer.map(item(), {type: Item, types}).at).toEqual("string date");
  });
});
