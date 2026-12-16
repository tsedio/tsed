import "@tsed/ajv";
import {Server, rootDir} from "./app/Server.js";
import {Controller} from "@tsed/di";
import {Get} from "@tsed/schema";
import {PlatformFastify} from "../src/index.js";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestSdk} from "@tsed/platform-test-sdk";
import SuperTest from "supertest";

const utils = PlatformTestSdk.create({
  rootDir,
  adapter: PlatformFastify,
  server: Server
});

@Controller("/string-error")
class TestStringError {
  @Get("/")
  scenario() {
    throw `<script>alert("x")</script> can't find A&B\nline2`;
  }
}

describe("StringErrorFilter (Fastify)", () => {
  beforeAll(
    utils.bootstrap({
      mount: {
        "/rest": [TestStringError]
      }
    })
  );
  afterAll(() => utils.reset());

  it("should send the thrown string as escaped text/html", async () => {
    const request = SuperTest(PlatformTest.callback());

    const response = await request.get("/rest/string-error").expect(404);

    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.text).toEqual("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; can&#39;t find A&amp;B<br />line2");
  });
});
