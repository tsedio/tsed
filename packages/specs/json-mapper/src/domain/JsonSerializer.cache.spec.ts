import "../components/DateMapper.js";
import "../components/PrimitiveMapper.js";
import {Any, Property} from "@tsed/schema";
import {JsonSerializer} from "./JsonSerializer.js";

class Payload {
  @Property()
  id: string;

  @Any()
  data: any;

  @Property()
  meta: Record<string, any>;
}

function userData(i: number) {
  return {
    constructor: `ctor-${i}`,
    prototype: {value: i},
    nested: {constructor: {name: `name-${i}`}, prototype: i, list: [{constructor: i}]}
  };
}

describe("JsonSerializer: compiled mapper cache (#3604)", () => {
  it("should not add a mapper per distinct own constructor/prototype key", () => {
    const serializer = new JsonSerializer();
    const cache = (serializer as any).cache as Map<any, any>;

    serializer.map(userData(-1));
    serializer.map(new Payload());
    const size = cache.size;

    for (let i = 0; i < 100; i++) {
      const data = userData(i);

      expect(serializer.map(data)).toEqual(data);
      expect(serializer.map({items: [data]})).toEqual({items: [data]});

      const payload = Object.assign(new Payload(), {id: `${i}`, data, meta: data});
      expect(serializer.map(payload)).toEqual({id: `${i}`, data, meta: data});
    }

    expect(cache.size).toEqual(size);
  });
});
