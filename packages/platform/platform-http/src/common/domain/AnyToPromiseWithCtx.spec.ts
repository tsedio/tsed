import {AnyToPromiseWithCtx} from "./AnyToPromiseWithCtx.js";
import {PlatformTest} from "../../testing/PlatformTest.js";

describe("AnyToPromiseWithCtx", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());

  it("should return value", async () => {
    const $ctx = PlatformTest.createRequestContext();
    const resolver = new AnyToPromiseWithCtx($ctx);

    const result = await resolver.call(() => "hello");

    expect(result).toEqual({
      data: "hello",
      state: "RESOLVED",
      type: "DATA"
    });
  });

  it("should reject with the error thrown after the headers are sent", async () => {
    const $ctx = PlatformTest.createRequestContext();
    const resolver = new AnyToPromiseWithCtx($ctx);
    const error = new Error("fail after write");

    const promise = resolver.call(async () => {
      Object.assign($ctx.getRes(), {headersSent: true});

      throw error;
    });

    await expect(promise).rejects.toBe(error);
  });
});
