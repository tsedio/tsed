import {PlatformHandlerType} from "@tsed/platform-router";

import {runHandler} from "./runHandler.js";

function run(handler: Function, {type = PlatformHandlerType.ENDPOINT, done = false, next = vi.fn()}: any = {}) {
  const $ctx: any = {error: "previous", isDone: () => done};

  return {$ctx, next, result: runHandler(handler, {type} as any, $ctx, next)};
}

describe("runHandler", () => {
  it("should call next in the same tick when the handler is synchronous", () => {
    const {$ctx, next} = run(() => "value");

    expect(next).toHaveBeenCalledExactlyOnceWith();
    expect($ctx.error).toBeUndefined();
  });

  it("should call next in the same tick with the error thrown by the handler", () => {
    const error = new Error("thrown");
    const {$ctx, next} = run(() => {
      throw error;
    });

    expect(next).toHaveBeenCalledExactlyOnceWith(error);
    expect($ctx.error).toEqual(error);
  });

  it("should wait for the promise of the handler", async () => {
    const {$ctx, next, result} = run(() => Promise.resolve("value"));

    expect(next).not.toHaveBeenCalled();

    await result;

    expect(next).toHaveBeenCalledExactlyOnceWith();
    expect($ctx.error).toBeUndefined();
  });

  it("should call next with the rejection of the handler", async () => {
    const error = new Error("rejected");
    const {$ctx, next, result} = run(() => Promise.reject(error));

    await result;

    expect(next).toHaveBeenCalledExactlyOnceWith(error);
    expect($ctx.error).toEqual(error);
  });

  it("should not pass the error when the response is already sent", () => {
    const {next} = run(
      () => {
        throw new Error("thrown");
      },
      {done: true}
    );

    expect(next).toHaveBeenCalledExactlyOnceWith();
  });

  it("should not call next after a response handler", () => {
    const {next} = run(() => "value", {type: PlatformHandlerType.RESPONSE_FN});

    expect(next).not.toHaveBeenCalled();
  });

  it("should call next once and let its error through", () => {
    const next = vi.fn(() => {
      throw new Error("next");
    });

    expect(() => run(() => "value", {next})).toThrow("next");
    expect(next).toHaveBeenCalledTimes(1);
  });
});
