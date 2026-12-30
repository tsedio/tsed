import {setTimeout} from "node:timers/promises";
import {DITest, GlobalProviders, configuration, injectable, injector, logger} from "@tsed/di";
import {type RedisClientType, createClient, createCluster} from "redis";
import {createConnection} from "./createConnection.js";
import {registerConnectionProvider} from "./registerConnectionProvider.js";

vi.mock("node:timers/promises", {spy: true});
vi.mock("redis", async () => {
  const {EventEmitter} = await import("node:events");
  const createClient = vi.fn((options: any) => {
    const close = () => {
      client.isOpen = false;
      client.isReady = false;
      client.emit("closed");
    };
    const client: any = Object.assign(new EventEmitter(), {
      options,
      isOpen: true,
      isReady: true,
      connect: vi.fn(() => Promise.resolve()),
      get: vi.fn(() => (client.isOpen ? Promise.resolve("value") : Promise.reject(new Error("The client is closed")))),
      close: vi.fn(() => Promise.resolve(close())),
      destroy: vi.fn(close),
      unref: vi.fn()
    });

    return client;
  });
  const createCluster = vi.fn((options: any) => ({
    options,
    isOpen: true,
    masters: [],
    replicas: [],
    connect: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve())
  }));

  return {createClient, createCluster};
});

const REDIS_CONNECTION = Symbol.for("REDIS_CONNECTION");
type REDIS_CONNECTION = RedisClientType;

registerConnectionProvider({token: REDIS_CONNECTION, name: "default"});

const onDestroy = vi.fn();

injectable(Symbol("app"))
  .factory(() => ({}))
  .hooks({$onDestroy: () => onDestroy()});

describe("RedisConnection", () => {
  describe("Redis", () => {
    beforeEach(() =>
      DITest.create({
        redis: [
          {
            name: "default",
            socket: {
              host: "localhost"
            },
            cache: true
          }
        ],
        cache: {} as any
      })
    );
    afterEach(() => DITest.reset());

    it("should create redis connection", () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      const cacheSettings = configuration().get("cache");

      expect((connection as any).options.socket.host).toEqual("localhost");
      expect(cacheSettings.redisInstance).toEqual(connection);
    });
  });

  describe("when the injector is destroyed", () => {
    beforeEach(() => DITest.create({redis: [{name: "default"}]}));
    afterEach(() => {
      vi.restoreAllMocks();
      return DITest.reset();
    });

    function getConnection(): any {
      const connection = DITest.get(REDIS_CONNECTION);

      onDestroy.mockImplementationOnce(async () => {
        await setTimeout(10);
        await connection.get("key");
      });

      return connection;
    }

    it("should close the connection after a hook that still uses Redis", async () => {
      const connection = getConnection();

      await DITest.reset();

      expect(connection.get).toHaveBeenCalledTimes(1);
      expect(connection.close).toHaveBeenCalledTimes(1);
      expect(connection.isOpen).toEqual(false);
      expect(vi.mocked(setTimeout).mock.lastCall?.[2]?.signal?.aborted).toEqual(true);
    });

    it("should destroy the connection after a hook that still uses Redis when Redis is down", async () => {
      const connection = getConnection();
      connection.isReady = false;

      await DITest.reset();

      expect(connection.get).toHaveBeenCalledTimes(1);
      expect(connection.close).not.toHaveBeenCalled();
      expect(connection.isOpen).toEqual(false);
      expect(connection.unref).toHaveBeenCalledTimes(1);

      connection.emit("ready");

      expect(connection.unref).toHaveBeenCalledTimes(2);
    });

    it("should destroy a connection that is still being opened", async () => {
      const client: any = createClient();
      client.isReady = false;
      client.connect.mockImplementationOnce(() => new Promise((resolve) => client.once("closed", resolve)));
      vi.mocked(createClient).mockReturnValueOnce(client);
      const connection = DITest.invoke(REDIS_CONNECTION);
      await vi.waitFor(() => expect(client.connect).toHaveBeenCalled());

      await Promise.all([expect(connection).rejects.toThrow("Connection is closed."), DITest.reset()]);

      expect(client.destroy).toHaveBeenCalledTimes(1);
    });

    it("should close every connection of the provider once", async () => {
      const connections = [DITest.get(REDIS_CONNECTION), await DITest.invoke(REDIS_CONNECTION)];

      await DITest.reset();

      connections.forEach((connection) => expect(connection.close).toHaveBeenCalledTimes(1));

      await DITest.create();
      await DITest.reset();

      connections.forEach((connection) => expect(connection.unref).toHaveBeenCalledTimes(1));
    });

    it("should close a connection registered once the injector is loaded", async () => {
      const token = Symbol("late");
      const connection = await injector().invoke<any>(registerConnectionProvider({token, name: "default"}));
      GlobalProviders.delete(token);

      await DITest.reset();

      expect(connection.close).toHaveBeenCalledTimes(1);
    });

    it("should leave a connection made with createConnection() to its caller", async () => {
      const count = injector().getProviders().length;
      const connection = await createConnection({name: "direct"});

      expect(injector().getProviders()).toHaveLength(count);

      await DITest.reset();

      expect(connection.isOpen).toEqual(true);
    });

    it("should open several connections with map(createConnection)", async () => {
      const connections = await Promise.all([{name: "a"}, {name: "b"}].map(createConnection));

      expect(connections).toHaveLength(2);
    });

    it("should leave a connection given by a test", async () => {
      const connection: any = createClient();
      await DITest.reset();
      await DITest.create({imports: [{token: REDIS_CONNECTION, use: connection}]});

      await DITest.reset();

      expect(connection.isOpen).toEqual(true);
    });

    it("should leave a connection that the app has closed", async () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      onDestroy.mockImplementationOnce(() => connection.close());

      await DITest.reset();

      expect(connection.close).toHaveBeenCalledTimes(1);
      expect(connection.destroy).not.toHaveBeenCalled();
      // the app can have closed it without waiting for Redis
      expect(connection.unref).toHaveBeenCalledTimes(1);
    });

    it("should release the connection when it is not closed in 2 seconds", async () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      const warn = vi.spyOn(logger(), "warn").mockReturnValue(undefined);
      vi.mocked(connection.close).mockReturnValueOnce(new Promise(() => {}));
      vi.mocked(setTimeout).mockResolvedValueOnce(undefined);

      await DITest.reset();

      expect(setTimeout).toHaveBeenLastCalledWith(2000, undefined, expect.anything());
      expect(connection.unref).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith({event: "REDIS_CLOSE_ERROR", error: new Error("Redis did not answer in time")});
    });
  });

  describe("Cluster", () => {
    beforeEach(() =>
      DITest.create({
        redis: [
          {
            name: "default",
            cache: true,
            nodes: []
          } as any
        ],
        cache: {} as any
      })
    );
    afterEach(() => DITest.reset());

    it("should create redis cluster connection", () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      const cacheSettings = configuration().get("cache");

      expect((connection as any).options.rootNodes).toEqual([]);
      expect(cacheSettings.redisInstance).toEqual(connection);
    });

    it("should destroy the unreachable nodes and close the others when the injector is destroyed", async () => {
      const connection = DITest.get(REDIS_CONNECTION);
      const [ready, pubSubNode, replica, pubSub]: any[] = Array.from({length: 4}, () => createClient());
      replica.isReady = pubSub.isReady = false;
      connection.masters.push({client: ready, pubSub: {client: pubSub}}, {});
      connection.replicas.push({client: replica});
      connection.pubSubNode = {client: pubSubNode};

      await DITest.reset();

      expect(replica.destroy).toHaveBeenCalledTimes(1);
      expect(pubSub.destroy).toHaveBeenCalledTimes(1);
      expect(ready.destroy).not.toHaveBeenCalled();
      expect(connection.close).toHaveBeenCalledTimes(1);
      expect(pubSubNode.unref).toHaveBeenCalledTimes(1);
    });

    it("should destroy the nodes found after the connection was closed", async () => {
      const node = createClient();
      const cluster: any = {isOpen: false, masters: [{client: node}], replicas: [], connect: () => Promise.resolve()};
      vi.mocked(createCluster).mockReturnValueOnce(cluster);

      await expect(createConnection({name: "direct", nodes: []} as any)).rejects.toThrow("Connection is closed.");

      expect(node.destroy).toHaveBeenCalledTimes(1);
    });
  });

  describe("Disabled connection", () => {
    beforeEach(() =>
      DITest.create({
        redis: [],
        cache: {} as any
      })
    );
    afterEach(() => DITest.reset());

    it("should create redis connection", () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);

      expect(connection).toEqual({
        name: "default"
      });
    });
  });
});
