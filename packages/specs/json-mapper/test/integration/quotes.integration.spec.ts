import {AdditionalProperties, CollectionOf, DiscriminatorKey, DiscriminatorValue, Format, Name, OneOf, Property} from "@tsed/schema";
import {deserialize} from "../../src/utils/deserialize.js";
import {serialize} from "../../src/utils/serialize.js";

describe("Quotes in the names given to the mappers", () => {
  it.each(["Nom de l'entreprise", 'the "name"', "back\\slash", "line\nbreak"])("should map the alias %j", (alias) => {
    @AdditionalProperties(true)
    class Model {
      @Name(alias)
      name: string;
    }

    const model = deserialize({[alias]: "value", other: "other"}, {type: Model});

    expect(model).toBeInstanceOf(Model);
    expect({...model}).toEqual({name: "value", other: "other"});
    expect(serialize(model)).toEqual({[alias]: "value", other: "other"});
  });

  it("should map the discriminator value", () => {
    class Shape {
      @DiscriminatorKey()
      type: string;
    }

    @DiscriminatorValue("painter's square")
    class Square extends Shape {
      @Property()
      size: number;
    }

    class Drawing {
      @CollectionOf(Shape)
      @OneOf(Square)
      shapes: Shape[];
    }

    const drawing = deserialize({shapes: [{type: "painter's square", size: 2}]}, {type: Drawing});
    const square = new Square();
    square.size = 2;

    expect(drawing.shapes[0]).toBeInstanceOf(Square);
    expect(serialize(square)).toEqual({type: "painter's square", size: 2});
  });

  it("should map the format", () => {
    class Model {
      @Property()
      @Format("o'clock" as any)
      time: string;
    }

    expect(serialize(deserialize({time: "10"}, {type: Model}))).toEqual({time: "10"});
  });
});
