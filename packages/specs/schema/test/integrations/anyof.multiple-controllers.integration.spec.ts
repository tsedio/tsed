import {BodyParams} from "@tsed/platform-params";

import {AnyOf, Nullable, OperationPath, Path, s} from "../../src/index.js";

describe("AnyOf on a model used by several controllers", () => {
  it("should keep anyOf items of the same type apart", () => {
    class Sender {
      @AnyOf(s.string().format("email"), s.string().const(""))
      @Nullable(String)
      email: string | null;
    }

    @Path("/controller1")
    class Controller1 {
      @OperationPath("POST", "/")
      method(@BodyParams() body: Sender) {}
    }

    @Path("/controller2")
    class Controller2 {
      @OperationPath("POST", "/")
      method(@BodyParams() body: Sender) {}
    }

    const spec: any = s.oas.compile({
      tokens: [
        {token: Controller1, rootPath: "/rest"},
        {token: Controller2, rootPath: "/rest"}
      ],
      specVersion: "3.1.0"
    });

    expect(spec.components.schemas.Sender.properties.email).toEqual({
      anyOf: [{type: "null"}, {type: "string", format: "email"}, {type: "string", enum: [""]}]
    });
  });
});
