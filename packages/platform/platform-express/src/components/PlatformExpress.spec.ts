import {$off, $on} from "@tsed/hooks";
import {application, PlatformContext} from "@tsed/platform-http";
import {getContext} from "@tsed/di";
import {PlatformExpress} from "./PlatformExpress.js";
import {PlatformTest} from "@tsed/platform-http/testing";

class Server {}

describe("PlatformExpress", () => {
  describe("create()", () => {
    it("should create platform", () => {
      const platform = PlatformExpress.create(Server, {});

      expect(platform.adapter).toBeInstanceOf(PlatformExpress);
    });
  });
  describe("bootstrap()", () => {
    it("should create platform", async () => {
      const platform = await PlatformExpress.bootstrap(Server, {});

      expect(platform.adapter).toBeInstanceOf(PlatformExpress);
    });
  });

  describe("useContext()", () => {
    async function callWithFailingHook(error: unknown, next: any) {
      const platform = PlatformExpress.create(Server, {});
      const use = vi.spyOn(application(), "use").mockReturnThis();
      const response = PlatformTest.createResponse();
      const ref = {};

      $on("$onRequest", ref, () => Promise.reject(error));

      try {
        platform.adapter.useContext();

        const middleware: any = use.mock.calls[0][0];
        await middleware(PlatformTest.createRequest(), response, next);
      } finally {
        $off(ref);
      }

      return response;
    }

    it("should pass the error of a $onRequest hook to next() in the request context", async () => {
      const error = new Error("test");
      const contexts: unknown[] = [];
      const next = vi.fn(() => contexts.push(getContext()));

      await callWithFailingHook(error, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(error);
      expect(contexts[0]).toBeInstanceOf(PlatformContext);
    });
    it("should pass an error to next() when a $onRequest hook rejects without a value", async () => {
      const next = vi.fn();

      await callWithFailingHook(undefined, next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });
    it("should finish the context when a $onRequest hook fails", async () => {
      const onResponse = vi.fn();
      const ref = {};

      $on("$onResponse", ref, onResponse);

      try {
        const response = await callWithFailingHook(new Error("test"), vi.fn());

        response.emit("close");
      } finally {
        $off(ref);
      }

      expect(onResponse).toHaveBeenCalledTimes(1);
    });
  });

  describe("bodyParser()", () => {
    beforeEach(() => {
      vi.resetAllMocks();
    });
    it("should return the body parser (json)", () => {
      const stub = vi.fn().mockReturnValue("body");

      const platform = PlatformExpress.create(Server, {
        express: {
          bodyParser: {
            json: stub
          }
        }
      });

      const result = platform.adapter.bodyParser("json", {strict: true});

      expect(result).toEqual("body");
      expect(stub).toHaveBeenCalledWith({strict: true, verify: expect.any(Function)});
    });
    it("should return the body parser (urlencoded)", () => {
      const stub = vi.fn().mockReturnValue("body");

      const platform = PlatformExpress.create(Server, {
        express: {
          bodyParser: {
            urlencoded: stub
          }
        }
      });

      const result = platform.adapter.bodyParser("urlencoded", {strict: true});

      expect(result).toEqual("body");
      expect(stub).toHaveBeenCalledWith({extended: true, strict: true, verify: expect.any(Function)});
    });
  });
});
