import {Context} from "@tsed/platform-params";
import {Controller} from "@tsed/di";
import {Get} from "@tsed/schema";
import {Server, rootDir} from "./app/Server.js";
import {PlatformExpress} from "../src/index.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestSdk} from "@tsed/platform-test-sdk";
import http from "node:http";

const utils = PlatformTestSdk.create({
  rootDir,
  adapter: PlatformExpress as any,
  server: Server,
  logger: {
    level: "off"
  }
});

@Controller("/error-after-headers")
class ErrorAfterHeadersCtrl {
  @Get("/")
  async get(@Context() $ctx: Context) {
    $ctx.response.raw.write("a");

    throw new Error("fail after write");
  }
}

describe("Error after the headers are sent", () => {
  beforeEach(
    utils.bootstrap({
      mount: {
        "/rest": [ErrorAfterHeadersCtrl]
      }
    })
  );
  afterEach(() => utils.reset());

  it("should close the connection instead of leaving the socket open", async () => {
    const server = http.createServer(PlatformTest.callback()).listen(0);
    const {port} = server.address() as {port: number};

    try {
      const outcome = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => resolve("open"), 2000);
        const req = http.get({port, path: "/rest/error-after-headers"}, (res) => {
          res.on("data", () => {});
          res.on("end", () => resolve("ended"));
          res.on("error", () => resolve("closed"));
          res.on("close", () => resolve("closed"));
        });
        req.on("error", () => resolve("closed"));
        req.on("close", () => clearTimeout(timer));
      });

      expect(outcome).not.toEqual("open");
    } finally {
      server.close();
    }
  });
});
