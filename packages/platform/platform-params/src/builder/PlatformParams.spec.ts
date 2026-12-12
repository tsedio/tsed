import {Injectable, injectable, injector, ProviderScope} from "@tsed/di";
import {buildPlatformParams, invokePlatformParams} from "../../test/helpers/buildPlatformParams.js";
import {ParamTypes} from "../domain/ParamTypes.js";
import {PathParams} from "../decorators/pathParams.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {QueryParams} from "../decorators/queryParams.js";
import {UsePipe} from "../decorators/usePipe.js";
import {BadRequest} from "@tsed/exceptions";
import {ParamValidationError} from "../errors/ParamValidationError.js";
import {JsonParameterStore} from "@tsed/schema";
import {ValidationPipe} from "../pipes/ValidationPipe.js";
import {createFakeHandlerContext} from "../../test/helpers/createFakeHandlerContext.js";

describe("PlatformParams", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());
  describe("getArg()", () => {
    it("should return REQUEST (node)", async () => {
      // GIVEN
      const {param, $ctx, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.NODE_REQUEST,
        dataPath: "$ctx.request.req"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getReq());
    });
    it("should return REQUEST (framework)", async () => {
      // GIVEN
      const {param, $ctx, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.REQUEST,
        dataPath: "$ctx.request.request"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRequest());
    });
    it("should return REQUEST (platform)", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.PLATFORM_REQUEST,
        dataPath: "$ctx.request"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.request);
    });
    it("should return RESPONSE (node)", async () => {
      // GIVEN
      const {param, $ctx, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.NODE_RESPONSE,
        dataPath: "$ctx.response.res"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRes());
    });
    it("should return RESPONSE (framework)", async () => {
      // GIVEN
      const {param, $ctx, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.RESPONSE,
        dataPath: "$ctx.response.response"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getResponse());
    });
    it("should return RESPONSE (platform)", async () => {
      // GIVEN
      const {param, $ctx, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.PLATFORM_RESPONSE,
        dataPath: "$ctx.response"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.response);
    });
    it("should return NEXT", async () => {
      // GIVEN
      const {param, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.NEXT_FN,
        dataPath: "next"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toBeInstanceOf(Function);
    });
    it("should return ERR", async () => {
      // GIVEN
      const {param, h, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.ERR,
        dataPath: "$ctx.error"
      });
      h.$ctx.error = new Error();

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual(h.$ctx.error);
    });
    it("should return $CTX", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.$CTX,
        dataPath: "$ctx"
      });

      // WHEN
      // @ts-ignore
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx);
    });
    it("should return RESPONSE_DATA", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.RESPONSE_DATA,
        dataPath: "$ctx.data"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.data);
    });
    it("should return ENDPOINT_INFO", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.ENDPOINT_INFO,
        dataPath: "$ctx.endpoint"
      });

      // @ts-ignore
      $ctx.endpoint = "endpoint";

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.endpoint);
    });
    it("should return BODY", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.BODY,
        dataPath: "$ctx.request.body"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRequest().body);
    });
    it("should return PATH", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.PATH,
        dataPath: "$ctx.request.params"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRequest().params);
    });
    it("should return QUERY", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.QUERY,
        dataPath: "$ctx.request.query"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRequest().query);
    });
    it("should return HEADER", async () => {
      // GIVEN
      const {param, h, platformParams, ctx} = await buildPlatformParams({
        paramType: ParamTypes.HEADER,
        dataPath: "$ctx.request.headers"
      });

      ctx.request.raw.headers["accept"] = "application/json";
      ctx.request.raw.headers["content-type"] = "application/json";

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual({
        accept: "application/json",
        "content-type": "application/json"
      });
    });
    it("should return COOKIES", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.COOKIES,
        dataPath: "$ctx.request.cookies"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getRequest().cookies);
    });
    it("should return SESSION", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.SESSION,
        dataPath: "$ctx.request.session"
      });

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.request.session);
    });
    it("should return LOCALS", async () => {
      // GIVEN
      const {param, h, $ctx, platformParams} = await buildPlatformParams({
        paramType: ParamTypes.LOCALS,
        dataPath: "$ctx.response.locals"
      });

      h.$ctx.error = new Error();

      // WHEN
      const pipes = await platformParams.getPipes(param);
      const value = await platformParams.getArg(h, pipes, param);

      // THEN
      expect(value).toEqual($ctx.getResponse().locals);
    });
  });
  describe("compileHandler()", () => {
    it("should build all params and return value (SINGLETON)", async () => {
      const platformParams = await invokePlatformParams();

      @Injectable()
      class MyCtrTest {
        get(@PathParams() params: any, @QueryParams() query: any) {
          return {params, query};
        }
      }

      injector().add(MyCtrTest);

      const handler = await platformParams.compileHandler({
        token: MyCtrTest,
        propertyKey: "get"
      });

      const $ctx = PlatformTest.createRequestContext({
        event: {
          request: {
            query: {
              test: "test"
            },
            params: {
              s: "s"
            }
          }
        }
      });

      const result = await handler({
        $ctx
      });

      expect(result).toEqual({
        query: {
          test: "test"
        },
        params: {
          s: "s"
        }
      });
    });
    it("should build all params and return value (REQUEST)", async () => {
      const platformParams = await invokePlatformParams();

      @Injectable({
        scope: ProviderScope.REQUEST
      })
      class MyCtrTest {
        get(@PathParams() params: any, @QueryParams() query: any) {
          return {params, query};
        }
      }

      const $ctx = PlatformTest.createRequestContext({
        event: {
          request: {
            query: {
              test: "test"
            },
            params: {
              s: "s"
            }
          }
        }
      });

      injector().add(MyCtrTest);

      const handler = await platformParams.compileHandler({
        token: MyCtrTest,
        propertyKey: "get"
      });

      const result = await handler({
        $ctx
      });

      expect(result).toEqual({
        query: {
          test: "test"
        },
        params: {
          s: "s"
        }
      });
    });
    it("should call without args", async () => {
      const platformParams = await invokePlatformParams();

      @Injectable()
      class MyCtrTest {
        get() {
          return "test";
        }
      }

      injector().add(MyCtrTest);

      const $ctx = PlatformTest.createRequestContext({
        event: {
          request: {
            query: {
              test: "test"
            },
            params: {
              s: "s"
            }
          }
        }
      });

      const handler = await platformParams.compileHandler({
        token: MyCtrTest,
        propertyKey: "get"
      });

      const result = await handler({
        $ctx
      });

      expect(result).toEqual("test");
    });
    it("should call a method without parameter synchronously and pass the context", async () => {
      const platformParams = await invokePlatformParams();

      @Injectable()
      class MyCtrNoParams {
        get(...args: any[]) {
          return args;
        }
      }

      injector().add(MyCtrNoParams);

      const $ctx = PlatformTest.createRequestContext();
      const handler = platformParams.compileHandler({token: MyCtrNoParams, propertyKey: "get"});

      const result = handler({$ctx});

      expect(result).toEqual([$ctx]);
    });
    it("should call a method without parameter on a REQUEST scoped instance per context", async () => {
      const platformParams = await invokePlatformParams();

      @Injectable({scope: ProviderScope.REQUEST})
      class MyCtrNoParamsRequest {
        get() {
          return this;
        }
      }

      injector().add(MyCtrNoParamsRequest);

      const handler = platformParams.compileHandler({token: MyCtrNoParamsRequest, propertyKey: "get"});

      const instance1 = await handler({$ctx: PlatformTest.createRequestContext()});
      const instance2 = await handler({$ctx: PlatformTest.createRequestContext()});

      expect(instance1).toBeInstanceOf(MyCtrNoParamsRequest);
      expect(instance1).not.toBe(instance2);
    });
    it("should wait for an instance built asynchronously before calling a method without parameter", async () => {
      const platformParams = await invokePlatformParams();
      class MyAsyncCtrNoParams {
        get() {
          return "async";
        }
      }

      injectable(MyAsyncCtrNoParams)
        .scope(ProviderScope.REQUEST)
        .asyncFactory(async () => new MyAsyncCtrNoParams());

      const handler = platformParams.compileHandler({token: MyAsyncCtrNoParams, propertyKey: "get"});

      const result = handler({$ctx: PlatformTest.createRequestContext()});

      expect(result).toBeInstanceOf(Promise);
      expect(await result).toEqual("async");
    });
    it("should return handler", async () => {
      const platformParams = await invokePlatformParams();

      const $ctx = PlatformTest.createRequestContext({
        event: {
          request: {
            query: {
              test: "test"
            },
            params: {
              s: "s"
            }
          }
        }
      });

      const handler = await platformParams.compileHandler({
        handler: ($ctx: any) => $ctx.request.query.test
      });

      const result = await handler({
        $ctx
      });

      expect(result).toEqual("test");
    });
  });
  describe("pipes resolution", () => {
    async function getParam() {
      return buildPlatformParams({paramType: ParamTypes.QUERY, dataPath: "$ctx.request.query", expression: "value"});
    }

    it("should pass the value returned by each synchronous pipe to the next one", async () => {
      const {param, h, platformParams} = await getParam();
      const calls: any[] = [];
      const pipes: any[] = [
        {transform: (value: any) => (calls.push(value), "a")},
        {transform: (value: any) => (calls.push(value), value + "b")},
        {transform: (value: any) => (calls.push(value), value + "c")}
      ];

      const result = platformParams.getArg(h, pipes, param);

      expect(result).toBeInstanceOf(Promise);
      expect(await result).toEqual("abc");
      expect(calls).toEqual([h, "a", "ab"]);
    });
    it("should pass the resolved value of an asynchronous pipe to the next synchronous pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const next = vi.fn((value: any) => value + "b");
      const pipes: any[] = [{transform: () => Promise.resolve("a")}, {transform: next}];

      expect(await platformParams.getArg(h, pipes, param)).toEqual("ab");
      expect(next).toHaveBeenCalledWith("a", param);
    });
    it("should pass the value a thenable resolves with to the next pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const thenable = {then: (resolve: any) => resolve("a")};
      const pipes: any[] = [{transform: () => thenable}, {transform: (value: any) => value + "b"}];

      expect(await platformParams.getArg(h, pipes, param)).toEqual("ab");
    });
    it("should pass the value a thenable with a subscribe() method resolves with to the next pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const thenable = {then: (resolve: any) => resolve("a"), subscribe() {}};
      const pipes: any[] = [{transform: () => thenable}, {transform: (value: any) => value + "b"}];

      expect(await platformParams.getArg(h, pipes, param)).toEqual("ab");
    });
    it("should pass the value a Proxy with a virtual then resolves with to the next pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const thenable = new Proxy({}, {get: (_, key) => (key === "then" ? (resolve: any) => resolve("a") : undefined)});
      const pipes: any[] = [{transform: () => thenable}, {transform: (value: any) => value + "b"}];

      expect(await platformParams.getArg(h, pipes, param)).toEqual("ab");
    });
    it("should read the then accessor of a thenable once", async () => {
      const {param, h, platformParams} = await getParam();
      let reads = 0;
      const thenable = {
        get then() {
          reads++;

          if (reads > 1) {
            throw new Error("then read twice");
          }

          return (resolve: any) => resolve("a");
        }
      };
      const pipes: any[] = [{transform: () => thenable}];

      expect(await platformParams.getArg(h, pipes, param)).toEqual("a");
      expect(reads).toEqual(1);
    });
    it("should reject with a ParamValidationError when a thenable with a subscribe() method rejects in the last pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const thenable = {then: (_: any, reject: any) => reject(new BadRequest("thenable error")), subscribe() {}};
      const pipes: any[] = [{transform: () => thenable}];

      const error: any = await platformParams.getArg(h, pipes, param).catch((er: any) => er);

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(error.origin.message).toEqual("thenable error");
    });
    it("should pass an object without then to the next pipe", async () => {
      const {param, h, platformParams} = await getParam();
      const object = {value: "a"};
      const next = vi.fn((value: any) => value);
      const pipes: any[] = [{transform: () => object}, {transform: next}];

      expect(await platformParams.getArg(h, pipes, param)).toBe(object);
      expect(next).toHaveBeenCalledWith(object, param);
    });
    it("should reject with a ParamValidationError when a pipe throws synchronously", async () => {
      const {param, h, platformParams} = await getParam();
      const next = vi.fn();
      const pipes: any[] = [
        {
          transform: () => {
            throw new BadRequest("sync error");
          }
        },
        {transform: next}
      ];

      const result = platformParams.getArg(h, pipes, param);

      expect(result).toBeInstanceOf(Promise);

      const error: any = await result.catch((er: any) => er);

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(error.origin.message).toEqual("sync error");
      expect(next).not.toHaveBeenCalled();
    });
    it("should reject with a ParamValidationError when a pipe rejects", async () => {
      const {param, h, platformParams} = await getParam();
      const pipes: any[] = [{transform: () => Promise.reject(new BadRequest("async error"))}];

      const error: any = await platformParams.getArg(h, pipes, param).catch((er: any) => er);

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(error.origin.message).toEqual("async error");
    });
  });

  describe("getArg() with a primitive value that cannot be cast", () => {
    class CastCtrl {
      get(@QueryParams("active") active: boolean, @QueryParams("page") page: number) {}
    }

    async function getCastError(index: number, setRequest: (raw: any) => void) {
      const platformParams = await invokePlatformParams();
      const param = JsonParameterStore.get(CastCtrl, "get", index);
      const h = createFakeHandlerContext();

      setRequest(h.$ctx.request.raw);

      const pipes = await platformParams.getPipes(param);

      return platformParams.getArg(h, pipes, param).catch((er: any) => er);
    }

    it("should reject with a 400 when no validator is registered (boolean query 'no')", async () => {
      const error: any = await getCastError(0, (raw) => {
        raw.query = {active: "no"};
      });

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(error.status).toEqual(400);
      expect(error.origin.name).toEqual("CAST_ERROR");
    });
    it("should reject with a 400 when the validator accepts a blank number (query ' ')", async () => {
      const validationPipe = await PlatformTest.invoke<ValidationPipe>(ValidationPipe);
      // like AJV with coerceTypes: " " == +" "
      (validationPipe as any).validators.set("default", {validate: (value: any) => value});

      const error: any = await getCastError(1, (raw) => {
        raw.query = {page: " "};
      });

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(error.status).toEqual(400);
      expect(error.origin.name).toEqual("CAST_ERROR");
    });
  });

  describe("compileHandler() with parameters", () => {
    class FailingPipe {
      transform() {
        return Promise.reject(new BadRequest("argument error"));
      }
    }

    injectable(FailingPipe);

    function createContext() {
      return PlatformTest.createRequestContext({event: {request: {query: {value: "test"}}}});
    }

    it("should call the method of a synchronous instance with the resolved arguments then the context", async () => {
      const platformParams = await invokePlatformParams();
      const stub = vi.fn().mockReturnValue("result");

      class MySyncCtrl {
        get(@QueryParams("value") value: string, ...rest: any[]) {
          return stub(value, ...rest);
        }
      }

      injectable(MySyncCtrl);

      const $ctx = createContext();
      const result = platformParams.compileHandler({token: MySyncCtrl, propertyKey: "get"})({$ctx});

      expect(result).toBeInstanceOf(Promise);
      expect(await result).toEqual("result");
      expect(stub).toHaveBeenCalledWith("test", $ctx);
    });
    it("should call the method of an instance built asynchronously", async () => {
      const platformParams = await invokePlatformParams();

      class MyAsyncCtrl {
        get(@QueryParams("value") value: string) {
          return `async ${value}`;
        }
      }

      injectable(MyAsyncCtrl)
        .scope(ProviderScope.REQUEST)
        .asyncFactory(async () => new MyAsyncCtrl());

      const result = await platformParams.compileHandler({token: MyAsyncCtrl, propertyKey: "get"})({$ctx: createContext()});

      expect(result).toEqual("async test");
    });
    it("should reject with one of the errors when the instance and an argument both reject", async () => {
      const platformParams = await invokePlatformParams();

      class MyRejectedCtrl {
        get(@QueryParams("value") @UsePipe(FailingPipe) value: string) {
          return value;
        }
      }

      injectable(MyRejectedCtrl)
        .scope(ProviderScope.REQUEST)
        .asyncFactory(() => Promise.reject(new Error("instance error")));

      const error: any = await platformParams
        .compileHandler({token: MyRejectedCtrl, propertyKey: "get"})({$ctx: createContext()})
        .catch((er: any) => er);

      // which one comes first is a race between the factory and the pipes, as with Promise.all()
      expect([error.message, error.origin?.message]).toEqual(
        expect.arrayContaining([expect.stringMatching(/instance error|argument error/)])
      );
    });
    it("should not call the method when an argument fails", async () => {
      const platformParams = await invokePlatformParams();
      const stub = vi.fn();

      class MyFailingCtrl {
        get(@QueryParams("value") @UsePipe(FailingPipe) value: string) {
          return stub(value);
        }
      }

      injectable(MyFailingCtrl);

      const error: any = await platformParams
        .compileHandler({token: MyFailingCtrl, propertyKey: "get"})({$ctx: createContext()})
        .catch((er: any) => er);

      expect(error).toBeInstanceOf(ParamValidationError);
      expect(stub).not.toHaveBeenCalled();
    });
  });
});
