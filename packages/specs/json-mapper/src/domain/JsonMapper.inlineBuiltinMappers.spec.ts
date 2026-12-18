import {AdditionalProperties, DateTime, Property} from "@tsed/schema";

import {DateMapper} from "../components/DateMapper.js";
import {CastError, PrimitiveMapper} from "../components/PrimitiveMapper.js";
import {JsonDeserializer} from "./JsonDeserializer.js";
import {getJsonMapperTypes} from "./JsonMapperTypesContainer.js";
import {JsonSerializer} from "./JsonSerializer.js";

class Primitives {
  @Property()
  label: string;

  @Property()
  next: string;

  @Property()
  count: number;

  @Property()
  enabled: boolean;
}

class Dated {
  @DateTime()
  at: Date;
}

@AdditionalProperties(Number)
class Counters {
  @Property()
  total: number;
}

const at = "2022-10-02T00:00:00.000Z";

function typesWith(model: any, mapper: any) {
  return new Map<any, any>(getJsonMapperTypes()).set(model, mapper);
}

function builtin(model: any): any {
  return getJsonMapperTypes().get(model);
}

describe("JsonMapper built-in mappers inlined", () => {
  describe.each([
    ["JsonSerializer", () => new JsonSerializer()],
    ["JsonDeserializer", () => new JsonDeserializer()]
  ] as const)("%s", (name, create) => {
    const isSerializer = name === "JsonSerializer";

    it("should return a string, a number and a boolean of their type as is", () => {
      const mapper = create();
      const result = mapper.map({label: "a", next: "", count: -0, enabled: false}, {type: Primitives});

      expect(result).toEqual({label: "a", next: "", count: -0, enabled: false});
      expect(Object.is(result.count, -0)).toBe(true);
    });

    it("should convert a value of another type with the built-in mapper", () => {
      const mapper = create();

      expect(mapper.map({label: 12, count: 3, enabled: true}, {type: Primitives})).toEqual({label: "12", count: 3, enabled: true});

      if (!isSerializer) {
        expect(mapper.map({label: "a", count: "12", enabled: "true"}, {type: Primitives})).toEqual({label: "a", count: 12, enabled: true});
        expect(mapper.map({count: "0"}, {type: Primitives})).toEqual({count: 0});
      }
    });

    it("should throw the CastError of the built-in mapper for NaN", () => {
      const mapper = create();

      expect(() => mapper.map({count: NaN}, {type: Primitives})).toThrow(CastError);
    });

    it("should map null as before", () => {
      const mapper = create();

      expect(mapper.map({label: null, count: null, enabled: null}, {type: Primitives})).toEqual({
        label: null,
        count: null,
        enabled: null
      });
    });

    it("should call a custom Number mapper registered before or after a first mapping", () => {
      const contexts: any[] = [];
      const custom = {
        serialize: (value: any, ctx: any) => (contexts.push(ctx), value * 10),
        deserialize: (value: any, ctx: any) => (contexts.push(ctx), value * 10)
      };

      const before = create();
      expect(before.map({count: 2}, {type: Primitives, types: typesWith(Number, custom)})).toEqual({count: 20});

      const after = create();
      expect(after.map({count: 2}, {type: Primitives})).toEqual({count: 2});
      expect(after.map({count: 2}, {type: Primitives, types: typesWith(Number, custom)})).toEqual({count: 20});
      expect(after.map({count: 2}, {type: Primitives})).toEqual({count: 2});

      expect(contexts[0]).toMatchObject({type: Number});
    });

    it("should call a subclass of PrimitiveMapper", () => {
      class UpperMapper extends PrimitiveMapper {
        protected String(data: any) {
          return String(data).toUpperCase();
        }
      }

      class SameMapper extends PrimitiveMapper {}

      const mapper = create();

      expect(mapper.map({label: "a"}, {type: Primitives, types: typesWith(String, new UpperMapper())})).toEqual({label: "A"});
      expect(mapper.map({label: "a", count: 1}, {type: Primitives, types: typesWith(String, new SameMapper())})).toEqual({
        label: "a",
        count: 1
      });
    });

    it("should call a conversion method replaced on the built-in mapper after a first mapping", () => {
      const mapper = create();
      const primitives = builtin(String);

      expect(mapper.map({label: "a"}, {type: Primitives})).toEqual({label: "a"});

      primitives.String = (value: any) => `x${value}`;

      try {
        expect(mapper.map({label: "a"}, {type: Primitives})).toEqual({label: "xa"});
      } finally {
        delete primitives.String;
      }

      expect(mapper.map({label: "a"}, {type: Primitives})).toEqual({label: "a"});
    });

    it("should map a conversion method replaced during a mapping as before", () => {
      const mapper = create();
      const primitives = builtin(String);

      mapper.map({label: "a", next: "b"}, {type: Primitives});

      const input = {
        get label() {
          primitives.String = (value: any) => `x${value}`;

          return "a";
        },
        next: "b"
      };

      try {
        // the serializer registered a function bound to the original method, the deserializer reads the method on each call
        expect(mapper.map(input, {type: Primitives})).toEqual(isSerializer ? {label: "a", next: "b"} : {label: "xa", next: "xb"});
      } finally {
        delete primitives.String;
      }
    });

    it("should call the mapper of a mapper table written or replaced during a mapping", () => {
      const written: any = create();

      written.map({label: "a", next: "b"}, {type: Primitives});

      const writeInput = {
        get label() {
          written.mappers.String = () => "written";

          return "a";
        },
        next: "b"
      };

      expect(written.map(writeInput, {type: Primitives})).toEqual({label: "written", next: "written"});

      const replaced: any = create();

      replaced.map({label: "a", next: "b"}, {type: Primitives});

      const replaceInput = {
        get label() {
          replaced.mappers = {...replaced.mappers, String: () => "replaced"};

          return "a";
        },
        next: "b"
      };

      expect(replaced.map(replaceInput, {type: Primitives})).toEqual({label: "replaced", next: "replaced"});
    });

    it("should throw a TypeError when the String type mapper is removed during a mapping", () => {
      const mapper = create();

      mapper.map({label: "a", next: "b"}, {type: Primitives});

      const input = {
        get label() {
          mapper.removeTypeMapper(String);

          return "a";
        },
        next: "b"
      };

      expect(() => mapper.map(input, {type: Primitives})).toThrow(TypeError);
    });
  });

  describe("JsonSerializer dates", () => {
    it("should serialize a date to its ISO string", () => {
      expect(new JsonSerializer().map({at: new Date(at)}, {type: Dated})).toEqual({at});
    });

    it("should not call a toISOString() overridden by a subclass of Date", () => {
      class LocalDate extends Date {
        toISOString() {
          return "local";
        }
      }

      expect(new JsonSerializer().map({at: new LocalDate(at)}, {type: Dated})).toEqual({at});
    });

    it("should throw the RangeError of an invalid date", () => {
      expect(() => new JsonSerializer().map({at: new Date(NaN)}, {type: Dated})).toThrow(RangeError);
    });

    it("should convert a value that is not a Date", () => {
      const serializer = new JsonSerializer();

      expect(serializer.map({at}, {type: Dated})).toEqual({at});
      expect(serializer.map({at: Date.parse(at)}, {type: Dated})).toEqual({at});
      expect(serializer.map({at: null}, {type: Dated})).toEqual({at: null});
    });

    it("should map a date marked as an ObjectID to its string", () => {
      const date = Object.assign(new Date(at), {_bsontype: "ObjectId", toString: () => "5f1"});

      expect(new JsonSerializer().map({at: date}, {type: Dated})).toEqual({at: "5f1"});
    });

    it("should call a custom date mapper with the format option", () => {
      const contexts: any[] = [];
      const custom = {serialize: (value: Date, ctx: any) => (contexts.push(ctx), "custom")};
      const serializer = new JsonSerializer();

      expect(serializer.map({at: new Date(at)}, {type: Dated})).toEqual({at});
      expect(serializer.map({at: new Date(at)}, {type: Dated, types: typesWith(Date, custom)})).toEqual({at: "custom"});
      expect(contexts[0]).toMatchObject({type: Date, options: {format: "date-time"}});
    });

    it("should call a serialize() replaced on the built-in date mapper, after or during a mapping", () => {
      const serializer = new JsonSerializer();
      const dates = builtin(Date) as DateMapper;

      expect(serializer.map({at: new Date(at)}, {type: Dated})).toEqual({at});

      dates.serialize = () => "replaced";

      try {
        expect(serializer.map({at: new Date(at)}, {type: Dated})).toEqual({at: "replaced"});
      } finally {
        delete (dates as any).serialize;
      }

      expect(serializer.map({at: new Date(at)}, {type: Dated})).toEqual({at});

      const input = {
        get at() {
          dates.serialize = () => "replaced";

          return new Date(at);
        }
      };

      try {
        // the registered function reads serialize() on each call
        expect(serializer.map(input, {type: Dated})).toEqual({at: "replaced"});
      } finally {
        delete (dates as any).serialize;
      }
    });
  });

  describe("JsonDeserializer additional properties", () => {
    it("should map the additional numbers with the built-in mapper", () => {
      expect(new JsonDeserializer().map({total: 1, a: 2, b: "3"}, {type: Counters})).toEqual({total: 1, a: 2, b: 3});
      expect(() => new JsonDeserializer().map({a: NaN}, {type: Counters})).toThrow(CastError);
    });
  });
});
