import {PlatformTest} from "@tsed/platform-http/testing";
import {Server} from "./SocketIOServer.js";
import {SocketIOService} from "../index.js";

async function createServiceFixture() {
  const namespace = {
    on: vi.fn()
  };
  const ioStub = {
    of: vi.fn().mockReturnValue(namespace)
  };
  const instance = {
    onConnection: vi.fn().mockResolvedValue(undefined),
    onDisconnect: vi.fn().mockResolvedValue(undefined)
  };

  const socket = {
    on: vi.fn()
  };

  const service = await PlatformTest.invoke(SocketIOService, [
    {
      token: Server,
      use: ioStub
    }
  ]);
  const reason = "transport error";

  return {namespace, ioStub, service, instance, socket, reason};
}

describe("SocketIOService", () => {
  beforeEach(() => PlatformTest.create());
  afterEach(() => PlatformTest.reset());

  describe("getNsp", () => {
    it.each([{input: "/"}, {input: /test/}])("should call io.of with $input and create namespace", async ({input}) => {
      const {service, namespace, ioStub, socket, instance, reason} = await createServiceFixture();

      const nspConf = service.getNsp(input);
      nspConf.instances.push(instance);

      namespace.on.mock.calls[0][1](socket);
      socket.on.mock.calls[0][1](reason);

      expect(ioStub.of).toHaveBeenCalledWith(input);
      expect(namespace.on).toHaveBeenCalledWith("connection", expect.any(Function));
      expect(instance.onConnection).toHaveBeenCalledWith(socket, namespace);
      expect(socket.on).toHaveBeenCalledWith("disconnect", expect.any(Function));
      expect(instance.onDisconnect).toHaveBeenCalledWith(socket, namespace, reason);
    });

    it("should log an error when onConnection or onDisconnect rejects", async () => {
      const {service, namespace, socket, instance, reason} = await createServiceFixture();
      const error = new Error("connection failed");
      vi.spyOn(PlatformTest.injector.logger, "error").mockReturnValue(undefined as any);
      instance.onConnection.mockRejectedValue(error);
      instance.onDisconnect.mockRejectedValue(error);

      service.getNsp("/").instances.push(instance);

      namespace.on.mock.calls[0][1](socket);
      socket.on.mock.calls[0][1](reason);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(PlatformTest.injector.logger.error).toHaveBeenCalledTimes(2);
      expect(PlatformTest.injector.logger.error).toHaveBeenCalledWith({
        event: "SOCKET_IO_ERROR",
        message: "connection failed",
        stack: error.stack
      });
    });
  });
});
