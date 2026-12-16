import {createServer, type Server as HttpServer} from "node:http";
import type {AddressInfo} from "node:net";
import {Client, StreamableHTTPClientTransport} from "@modelcontextprotocol/client";
import type {AuthInfo, ServerContext} from "@modelcontextprotocol/server";
import {inject} from "@tsed/di";
import {PlatformTest} from "@tsed/platform-http/testing";
import {PlatformTestSdk} from "@tsed/platform-test-sdk";
import {s} from "@tsed/schema";
import {defineTool} from "../src/common/index.js";
import {PlatformMcpModule} from "../src/http/index.js";
import {mcp, rootDir, Server} from "./app/Server.js";
import {startUpstreamHttpServer} from "./fixtures/upstream.js";

const verifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    if (token !== "valid-token") {
      throw new Error("Unknown token");
    }

    return {token, clientId: "client", scopes: [], expiresAt: Math.floor(Date.now() / 1000) + 3600};
  }
};

const whoAmI = defineTool({
  name: "who-am-i",
  description: "Returns the identity of the caller",
  inputSchema: s.object({}),
  handler(_args: unknown, ctx: ServerContext) {
    return {clientId: ctx.http?.authInfo?.clientId};
  }
});

export function describeMcpProtocol(name: string, adapter: unknown) {
  describe(`MCP protocol revisions with ${name}`, () => {
    const utils = PlatformTestSdk.create({
      rootDir,
      adapter: adapter as any,
      server: Server,
      logger: {
        level: "off"
      }
    });
    let upstream: Awaited<ReturnType<typeof startUpstreamHttpServer>>;
    let http: HttpServer;
    let origin: string;
    const clients: Client[] = [];

    async function connect(path: string, mode: "auto" | "legacy", token?: string) {
      const client = new Client({name: "test-client", version: "1.0.0"}, {versionNegotiation: {mode}});

      clients.push(client);

      await client.connect(
        new StreamableHTTPClientTransport(new URL(path, origin), {
          requestInit: token ? {headers: {authorization: `Bearer ${token}`}} : undefined
        })
      );

      return client;
    }

    beforeAll(async () => {
      upstream = await startUpstreamHttpServer();

      await utils.bootstrap({
        mcp: [
          {...mcp, path: "/mcp", modernProtocol: true},
          {path: "/mcp/gateway", modernProtocol: true, upstream: {type: "http", url: upstream.url}},
          {
            path: "/mcp/secured",
            modernProtocol: true,
            tools: [whoAmI],
            auth: {issuer: "https://auth.example.com", resource: "https://mcp.example.com/mcp/secured", verifier}
          },
          {path: "/mcp/default", tools: mcp.tools}
        ]
      })();

      http = createServer(PlatformTest.callback());
      await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
      origin = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    });

    afterEach(async () => {
      await Promise.all(clients.splice(0).map((client) => client.close()));
    });

    afterAll(async () => {
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
      await utils.reset();
      await upstream.close();
    });

    it.each([
      ["auto", "modern", "2026-07-28"],
      ["legacy", "legacy", "2025-11-25"]
    ] as const)("serves the local declarations to a client in %s mode", async (mode, era, version) => {
      const client = await connect("/mcp", mode);

      expect(client.getProtocolEra()).toEqual(era);
      expect(client.getNegotiatedProtocolVersion()).toEqual(version);

      const {tools} = await client.listTools();

      expect(tools.map((tool) => tool.name)).toContain("test-tool");

      const result = await client.callTool({name: "test-tool", arguments: {id: "1"}});

      expect(result.content).toEqual([{type: "text", text: "Processed tool invocation for 1"}]);

      const failure = await client.callTool({name: "test-tool", arguments: {id: "error"}});

      expect(failure.isError).toBe(true);

      const resource = await client.readResource({uri: "tsed://resources/test"});

      expect(resource.contents).toHaveLength(1);

      const {prompts} = await client.listPrompts();

      expect(prompts.map((prompt) => prompt.name)).toContain("prompt");
    });

    it("forwards an upstream server to a 2026-07-28 client", async () => {
      const client = await connect("/mcp/gateway", "auto");

      const result = await client.callTool({name: "echo", arguments: {message: "hello"}});

      expect(client.getProtocolEra()).toEqual("modern");
      expect(result.content).toEqual([{type: "text", text: "upstream:hello"}]);
    });

    it("gives the verified identity to the handlers of a 2026-07-28 request", async () => {
      const client = await connect("/mcp/secured", "auto", "valid-token");

      const result = await client.callTool({name: "who-am-i", arguments: {}});

      expect(client.getProtocolEra()).toEqual("modern");
      expect(result.structuredContent).toEqual({clientId: "client"});
    });

    it("rejects a 2026-07-28 request without a valid token", async () => {
      await expect(connect("/mcp/secured", "auto", "unknown-token")).rejects.toThrow();
    });

    it("keeps the 2025 revisions without modernProtocol", async () => {
      const client = await connect("/mcp/default", "auto");

      expect(client.getProtocolEra()).toEqual("legacy");
      expect(client.getNegotiatedProtocolVersion()).toEqual("2025-11-25");
    });

    it("ends the subscription streams when the application stops", async () => {
      const client = await connect("/mcp", "auto");
      const subscription = await client.listen({toolsListChanged: true});

      await inject(PlatformMcpModule).$onDestroy();

      await expect(subscription.closed).resolves.toBeDefined();
    });
  });
}
