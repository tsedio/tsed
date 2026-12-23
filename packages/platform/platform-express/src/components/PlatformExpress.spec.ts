import {$off, $on} from "@tsed/hooks";
import {application} from "@tsed/platform-http";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformExpress} from "./PlatformExpress.js";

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
    it("should pass the error thrown by a $onRequest hook to next()", async () => {
      const platform = PlatformExpress.create(Server, {});
      const use = vi.spyOn(application(), "use").mockReturnThis();
      const error = new Error("test");
      const next = vi.fn();
      const ref = {};

      $on("$onRequest", ref, () => {
        throw error;
      });

      try {
        platform.adapter.useContext();

        const middleware: any = use.mock.calls[0][0];
        await middleware(PlatformTest.createRequest(), PlatformTest.createResponse(), next);
      } finally {
        $off(ref);
      }

      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(error);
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
