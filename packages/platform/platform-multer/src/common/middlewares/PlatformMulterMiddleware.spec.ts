import {inject, injectable} from "@tsed/di";
import {Exception} from "@tsed/exceptions";
import {MULTER_MODULE} from "../constants/constants.js";
import {MulterError} from "multer";
import {MulterOptions} from "../decorators/multerOptions.js";
import {MultipartFile} from "../decorators/multipartFile.js";
import {PlatformMulterMiddleware} from "./PlatformMulterMiddleware.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {catchAsyncError} from "@tsed/core";
import {s} from "@tsed/schema";

async function getFixture(options = {}) {
  class Test {
    @MulterOptions(options)
    upload(@MultipartFile("file1") file1: any) {}
  }

  const multerMiddleware = vi.fn();
  const multer = {
    fields: vi.fn().mockReturnValue(multerMiddleware)
  };

  injectable(MULTER_MODULE).factory(() => {
    return {
      get: vi.fn().mockReturnValue(multer)
    };
  });

  const middleware = await inject<PlatformMulterMiddleware>(PlatformMulterMiddleware);
  const ctx: any = PlatformTest.createRequestContext();
  ctx.endpoint = s.store.method(Test, "upload");

  const multerModuleFactory = inject<{get: any}>(MULTER_MODULE);

  return {middleware, ctx, multer, multerModuleFactory, multerMiddleware};
}

describe("PlatformMulterMiddleware", () => {
  beforeEach(() =>
    PlatformTest.create({
      multer: {
        dest: "/dest"
      }
    })
  );
  afterEach(() => PlatformTest.reset());
  it("should create middleware", async () => {
    const {middleware, ctx, multer, multerModuleFactory, multerMiddleware} = await getFixture({});

    await middleware.use(ctx);

    expect(multerModuleFactory.get).toHaveBeenCalledWith({
      dest: "/dest"
    });
    expect(multer.fields).toHaveBeenCalledWith([{maxCount: undefined, name: "file1"}]);
    expect(multerMiddleware).toHaveBeenCalledWith(ctx.request.raw, ctx.response.raw);
  });
  it("should create middleware with storage", async () => {
    const {middleware, ctx, multer, multerModuleFactory, multerMiddleware} = await getFixture({
      storage: "storage"
    });

    await middleware.use(ctx);

    expect(multerModuleFactory.get).toHaveBeenCalledWith({
      storage: "storage"
    });
    expect(multer.fields).toHaveBeenCalledWith([{maxCount: undefined, name: "file1"}]);
    expect(multerMiddleware).toHaveBeenCalledWith(ctx.request.raw, ctx.response.raw);
  });
  it("should catch error with code", async () => {
    const {middleware, ctx, multerMiddleware} = await getFixture();
    const error = new MulterError("LIMIT_FILE_SIZE", "field");

    multerMiddleware.mockRejectedValue(error);

    const actualError: any | undefined = await catchAsyncError(() => middleware.use(ctx));

    expect(actualError).toBeInstanceOf(Exception);
    expect(actualError?.message).toEqual("File too large");
    expect(actualError?.status).toEqual(400);
  });
  it("should throw error without code", async () => {
    const {middleware, ctx, multerMiddleware} = await getFixture();

    multerMiddleware.mockRejectedValue(new Error("test"));

    let actualError: any;
    try {
      await middleware.use(ctx);
    } catch (er) {
      actualError = er;
    }

    expect(actualError.message).toEqual("test");
  });
  it("should create the multer middleware once per endpoint", async () => {
    const {middleware, ctx, multer, multerModuleFactory, multerMiddleware} = await getFixture({});

    class Other {
      @MulterOptions({dest: "/other"})
      upload(@MultipartFile("file2") file2: any) {}
    }

    const otherCtx: any = PlatformTest.createRequestContext();
    otherCtx.endpoint = s.store.method(Other, "upload");

    await middleware.use(ctx);
    await middleware.use(ctx);
    await middleware.use(otherCtx);
    await middleware.use(otherCtx);

    expect(multerModuleFactory.get.mock.calls).toEqual([[{dest: "/dest"}], [{dest: "/other"}]]);
    expect(multer.fields.mock.calls).toEqual([[[{name: "file1", maxCount: undefined}]], [[{name: "file2", maxCount: undefined}]]]);
    expect(multerMiddleware).toHaveBeenCalledTimes(4);
  });
  it("should create the multer middleware once when the first uploads overlap", async () => {
    const {middleware, ctx, multerModuleFactory, multerMiddleware} = await getFixture({});

    await Promise.all([middleware.use(ctx), middleware.use(ctx), middleware.use(ctx)]);

    expect(multerModuleFactory.get).toHaveBeenCalledTimes(1);
    expect(multerMiddleware).toHaveBeenCalledTimes(3);
  });
  it("should use the multer configuration of the current application", async () => {
    const {middleware, ctx, multer} = await getFixture({});
    await middleware.use(ctx);

    await PlatformTest.reset();
    await PlatformTest.create({multer: {dest: "/second"}});

    const get = vi.fn().mockReturnValue(multer);
    injectable(MULTER_MODULE).factory(() => ({get}));

    await inject<PlatformMulterMiddleware>(PlatformMulterMiddleware).use(ctx);

    expect(get).toHaveBeenCalledWith({dest: "/second"});
  });
  it("should create the multer middleware again after an error", async () => {
    const {middleware, ctx, multerModuleFactory, multerMiddleware} = await getFixture({});

    multerModuleFactory.get.mockImplementationOnce(() => {
      throw new Error("mkdir failed");
    });

    const error = await catchAsyncError(() => middleware.use(ctx));
    await middleware.use(ctx);

    expect(error?.message).toEqual("mkdir failed");
    expect(multerMiddleware).toHaveBeenCalledTimes(1);
  });
});
