import type {IncomingMessage, ServerResponse} from "node:http";
import {McpServer} from "@modelcontextprotocol/server";
import {afterEach, beforeEach, describe, expect, it, type Mock, vi} from "vitest";

const {app, listenServer, NodeStreamableHTTPServerTransport, hostHeaderValidation, localhostHostValidation, express, routeHandlers} =
  vi.hoisted(() => {
  const routeHandlers = new Map<string, Function>();
  const listeners = new Map<string, Function>();
  const listenServer = {
    on: vi.fn((event: string, handler: Function) => {
      listeners.set(event, handler);
      return listenServer;
    })
  };
  const app = {
    use: vi.fn(),
    post: vi.fn((path: string, handler: Function) => routeHandlers.set(path, handler)),
    get: vi.fn((path: string, handler: Function) => routeHandlers.set(`GET ${path}`, handler)),
    delete: vi.fn((path: string, handler: Function) => routeHandlers.set(`DELETE ${path}`, handler)),
    listen: vi.fn((_port: number, _host: string, handler: Function) => {
      handler();
      return listenServer;
    })
  };
  const express = Object.assign(
    vi.fn(() => app),
    {json: vi.fn(() => "json-middleware")}
  );
  const NodeStreamableHTTPServerTransport = vi.fn(function () {
    return {close: vi.fn(), handleRequest: vi.fn().mockResolvedValue(undefined)};
  });
  const hostHeaderValidation = vi.fn((_hosts: string[]) => (_req: IncomingMessage, _res: ServerResponse) => true);
  const localhostHostValidation = vi.fn(() => (_req: IncomingMessage, _res: ServerResponse) => true);

  return {
    app,
    listenServer,
    NodeStreamableHTTPServerTransport,
    hostHeaderValidation,
    localhostHostValidation,
    express,
    routeHandlers,
    listeners
  };
});

vi.mock("express", () => ({default: express}));
vi.mock("@modelcontextprotocol/node", () => ({NodeStreamableHTTPServerTransport, hostHeaderValidation, localhostHostValidation}));

import {mcpStreamableServer} from "./mcpStreamableServer.js";

describe("mcpStreamableServer", () => {
  let createServer: Mock<() => McpServer>;
  let servers: McpServer[];

  beforeEach(() => {
    vi.clearAllMocks();
    hostHeaderValidation.mockImplementation(() => () => true);
    localhostHostValidation.mockImplementation(() => () => true);
    delete process.env.HOST;
    delete process.env.ALLOWED_HOSTS;
    routeHandlers.clear();
    servers = [];
    createServer = vi.fn<() => McpServer>(() => {
      let transport: {close: () => unknown} | undefined;
      const server = {
        connect: vi.fn().mockImplementation((value) => {
          transport = value;
        }),
        close: vi.fn().mockImplementation(() => transport?.close())
      };

      servers.push(server as unknown as McpServer);

      return server as unknown as McpServer;
    });
  });

  afterEach(() => {
    delete process.env.HOST;
    delete process.env.ALLOWED_HOSTS;
    const close = listenServer.on.mock.calls.find(([event]) => event === "close")?.[1] as Function | undefined;
    close?.();
  });

  it("configures an Express MCP endpoint", async () => {
    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(app.listen).toHaveBeenCalled());

    expect(express.json).toHaveBeenCalledOnce();
    expect(app.use).toHaveBeenCalledWith("json-middleware");
    expect(app.post).toHaveBeenCalledWith("/mcp", expect.any(Function));
    expect(app.listen).toHaveBeenCalledWith(3000, "127.0.0.1", expect.any(Function));
  });

  it("listens on HOST when it is set", async () => {
    process.env.HOST = "0.0.0.0";

    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(app.listen).toHaveBeenCalled());

    expect(app.listen).toHaveBeenCalledWith(3000, "0.0.0.0", expect.any(Function));
  });

  it("allows configured ALLOWED_HOSTS through hostHeaderValidation", async () => {
    const {hostHeaderValidation: realHostHeaderValidation} = await vi.importActual<typeof import("@modelcontextprotocol/node")>(
      "@modelcontextprotocol/node"
    );
    hostHeaderValidation.mockImplementation((hosts: string[]) => realHostHeaderValidation(hosts));
    process.env.ALLOWED_HOSTS = " 192.168.1.10 , mcp.internal , ";

    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(routeHandlers.get("/mcp")).toBeDefined());

    expect(hostHeaderValidation).toHaveBeenCalledWith(["192.168.1.10", "mcp.internal"]);
    expect(localhostHostValidation).not.toHaveBeenCalled();

    const allowedReq = {headers: {host: "192.168.1.10:3000"}, body: {jsonrpc: "2.0"}};
    const allowedRes = {on: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn()};
    await routeHandlers.get("/mcp")!(allowedReq, allowedRes);
    expect(createServer).toHaveBeenCalledOnce();

    createServer.mockClear();
    const blockedReq = {headers: {host: "rebind.example:3000"}, body: {jsonrpc: "2.0"}};
    const blockedRes = {
      on: vi.fn(),
      statusCode: 200,
      setHeader: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      writeHead: vi.fn().mockReturnThis(),
      end: vi.fn()
    };
    await routeHandlers.get("/mcp")!(blockedReq, blockedRes);
    expect(createServer).not.toHaveBeenCalled();
  });

  it("does not handle a request the Host check rejects", async () => {
    const validateHost = vi.fn(() => false);
    localhostHostValidation.mockReturnValue(validateHost);

    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(routeHandlers.get("/mcp")).toBeDefined());
    const req = {headers: {host: "rebind.example"}};
    const res = {};

    await routeHandlers.get("/mcp")!(req, res);

    expect(validateHost).toHaveBeenCalledWith(req, res);
    expect(createServer).not.toHaveBeenCalled();
    expect(NodeStreamableHTTPServerTransport).not.toHaveBeenCalled();
  });

  it.each(["GET", "DELETE"])("answers 405 to %s requests, which a stateless endpoint does not serve", async (method) => {
    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(routeHandlers.get(`${method} /mcp`)).toBeDefined());

    const res = {status: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(), json: vi.fn()};

    routeHandlers.get(`${method} /mcp`)!({}, res);

    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.set).toHaveBeenCalledWith("Allow", "POST");
    expect(res.json).toHaveBeenCalledWith({jsonrpc: "2.0", error: {code: -32000, message: "Method not allowed."}, id: null});
    expect(createServer).not.toHaveBeenCalled();
  });

  it("creates a transport and dispatches each MCP request", async () => {
    void mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(routeHandlers.get("/mcp")).toBeDefined());
    const on = vi.fn();
    const req = {body: {jsonrpc: "2.0"}};
    const res = {on};

    await routeHandlers.get("/mcp")!(req, res);

    const transport = NodeStreamableHTTPServerTransport.mock.results[0].value;
    expect(NodeStreamableHTTPServerTransport).toHaveBeenCalledWith({sessionIdGenerator: undefined, enableJsonResponse: true});
    expect(createServer).toHaveBeenCalledOnce();
    expect(servers[0].connect).toHaveBeenCalledWith(transport);
    expect(transport.handleRequest).toHaveBeenCalledWith(req, res, req.body);

    on.mock.calls.find(([event]) => event === "close")![1]();
    expect(transport.close).toHaveBeenCalledOnce();
  });

  it("rejects when Express cannot start", async () => {
    const result = mcpStreamableServer(createServer);
    await vi.waitFor(() => expect(listenServer.on).toHaveBeenCalledWith("error", expect.any(Function)));
    const error = new Error("port unavailable");
    listenServer.on.mock.calls.find(([event]) => event === "error")![1](error);

    await expect(result).rejects.toThrow(error);
  });
});
