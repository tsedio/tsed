import {ContentType, Get} from "@tsed/schema";
import {afterAll, beforeAll, describe, expect, it, vi} from "vitest";
import {Controller} from "@tsed/di";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestingSdkOpts} from "../interfaces/index.js";
import SuperTest from "supertest";
import {createReadStream} from "node:fs";
import {Readable} from "node:stream";
import {join} from "node:path";

const rootDir = import.meta.dirname; // automatically replaced by import.meta.dirname on build

const respondedUrls: string[] = [];

@Controller("/stream")
class TestStreamCtrl {
  $onResponse($ctx: any) {
    respondedUrls.push($ctx.request.url);
  }

  @Get("/scenario1")
  @ContentType("application/json")
  testScenario1() {
    return createReadStream(join(rootDir, "../data/response.data.json"), "utf-8");
  }

  @Get("/scenario1b")
  @ContentType("application/json")
  testScenario2() {
    return Promise.resolve(createReadStream(join(rootDir, "../data/response.data.json"), "utf-8"));
  }

  @Get("/scenario2")
  @ContentType("application/json")
  testScenario3() {
    return createReadStream(join(rootDir, "../data/missing.data.json"), "utf-8");
  }

  @Get("/scenario3")
  @ContentType("application/json")
  testScenario4() {
    const stream = new Readable({read() {}});
    stream.push('{"id":');
    setTimeout(() => stream.destroy(new Error("stream failure")), 50);

    return stream;
  }
}

export function testStream(options: PlatformTestingSdkOpts) {
  let request: SuperTest.Agent;

  beforeAll(
    PlatformTest.bootstrap(options.server, {
      ...options,
      mount: {
        "/rest": [TestStreamCtrl]
      }
    })
  );
  beforeAll(() => {
    request = SuperTest(PlatformTest.callback());
  });
  afterAll(PlatformTest.reset);

  describe("Scenario1: when endpoint return a stream", () => {
    describe("GET /rest/stream/scenario1", () => {
      it("should return a body", async () => {
        const response = await request.get("/rest/stream/scenario1");

        expect(response.headers["content-type"]).toContain("application/json");
        expect(response.body).toEqual({id: "1"});
      });
    });

    describe("GET /rest/stream/scenario1b", () => {
      it("should return a body", async () => {
        const response = await request.get("/rest/stream/scenario1b");

        expect(response.body).toEqual({id: "1"});
      });
    });
  });

  describe("Scenario2: when the stream returned by the endpoint fails", () => {
    it("should answer an error and keep serving requests", async () => {
      // Koa pipes the body itself and closes the socket, the other platforms answer a 500
      const status = await request.get("/rest/stream/scenario2").then(
        (response) => response.status,
        (error) => error.code
      );

      expect([500, "ECONNRESET"]).toContain(status);

      const next = await request.get("/rest/stream/scenario1");

      expect(next.body).toEqual({id: "1"});
    });
  });

  describe("Scenario3: when the stream fails after the headers are sent", () => {
    it("should destroy the response, finish the context and keep serving requests", async () => {
      // the response is destroyed: the transfer is aborted, not ended with a truncated body
      await expect(request.get("/rest/stream/scenario3")).rejects.toMatchObject({code: "ECONNRESET"});

      await vi.waitFor(() => expect(respondedUrls).toContain("/rest/stream/scenario3"));

      const next = await request.get("/rest/stream/scenario1");

      expect(next.body).toEqual({id: "1"});
    });
  });
}
