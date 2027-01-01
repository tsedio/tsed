import type {McpServer} from "@modelcontextprotocol/server";
import {logger} from "@tsed/di";

export async function mcpStreamableServer(createServer: () => McpServer | Promise<McpServer>) {
  const {NodeStreamableHTTPServerTransport, hostHeaderValidation, localhostHostValidation} = await import("@modelcontextprotocol/node");
  // @ts-ignore
  const {default: express} = await import("express");

  const app = express();
  app.use(express.json());

  const allowedHosts = process.env.ALLOWED_HOSTS?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  // answers 403 itself when Host is not allowed, so a DNS-rebound request never reaches the endpoint
  const validateHost = allowedHosts?.length ? hostHeaderValidation(allowedHosts) : localhostHostValidation();

  app.post("/mcp", async (req: any, res: any) => {
    if (!validateHost(req, res)) {
      return;
    }

    const server = await createServer();
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });
    let closed = false;

    const closeServer = async () => {
      if (closed) {
        return;
      }

      closed = true;
      await server.close();
    };

    res.on("close", closeServer);

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } finally {
      res.off?.("close", closeServer);
      await closeServer();
    }
  });

  // the endpoint is stateless: there is no event stream to open nor session to delete
  const methodNotAllowed = (_req: any, res: any) => {
    res
      .status(405)
      .set("Allow", "POST")
      .json({jsonrpc: "2.0", error: {code: -32000, message: "Method not allowed."}, id: null});
  };

  app.get("/mcp", methodNotAllowed);
  app.delete("/mcp", methodNotAllowed);

  const port = parseInt(process.env.PORT || "3000");
  const host = process.env.HOST || "127.0.0.1";

  return new Promise((resolve, reject) => {
    app
      .listen(port, host, () => {
        logger().info({
          event: "MCP_STREAMABLE_SERVER",
          state: "OK",
          message: `Running http://${host}:${port}/mcp`
        });
      })
      .on("close", () => resolve(true))
      .on("error", (error: any) => {
        logger().error({
          event: "MCP_STREAMABLE_SERVER",
          state: "KO",
          message: error.message
        });
        reject(error);
      });
  });
}
