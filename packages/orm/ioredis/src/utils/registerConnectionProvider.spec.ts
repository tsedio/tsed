import {setTimeout} from "node:timers/promises";
import {DITest, GlobalProviders, configuration, injectable, injector, logger} from "@tsed/di";
import {Redis} from "ioredis";
import {createConnection} from "./createConnection.js";
import {registerConnectionProvider} from "./registerConnectionProvider.js";

vi.mock("node:timers/promises", {spy: true});
vi.mock("ioredis", () => {
  class MockConnection {
    status = "ready";
    get = vi.fn(() => (this.status === "end" ? Promise.reject(new Error("Connection is closed.")) : Promise.resolve("value")));
    quit = vi.fn(() => {
      this.status = "end";
      return Promise.resolve("OK");
    });
    disconnect = vi.fn(() => {
      this.status = "end";
    });

    connect() {
      return Promise.resolve(undefined);
    }
  }

  class MockRedis extends MockConnection {
    static Cluster = class extends MockConnection {
      connector: any = {};

      constructor(
        public nodes: any,
        public options: any
      ) {
        super();
        this.connector.options = options;
      }
    };
    connector: any = {};

    constructor(public options: any) {
      super();
      this.connector.options = options;
    }
  }

  return {Redis: MockRedis, default: {Redis: MockRedis}};
});

const REDIS_CONNECTION = Symbol.for("REDIS_CONNECTION");
type REDIS_CONNECTION = Redis;

registerConnectionProvider({token: REDIS_CONNECTION, name: "default"});

const onDestroy = vi.fn();

injectable(Symbol("app"))
  .factory(() => ({}))
  .hooks({$onDestroy: () => onDestroy()});

describe("RedisConnection", () => {
  describe("Redis", () => {
    beforeEach(() =>
      DITest.create({
        ioredis: [
          {
            name: "default",
            host: "localhost",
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

      expect((connection as any).options).toMatchObject({
        host: "localhost",
        lazyConnect: true,
        reconnectOnError: expect.any(Function)
      });
      expect(cacheSettings.redisInstance).toEqual(connection);
    });
  });
  describe("when the injector is destroyed", () => {
    beforeEach(() => DITest.create({ioredis: [{name: "default"}]}));
    afterEach(() => {
      vi.restoreAllMocks();
      return DITest.reset();
    });

    function getConnection() {
      const connection = DITest.get<Redis>(REDIS_CONNECTION);

      onDestroy.mockImplementationOnce(async () => {
        await setTimeout(10);
        await connection.get("key");
      });

      return connection;
    }

    it("should quit the connection after a hook that still uses Redis", async () => {
      const connection = getConnection();

      await DITest.reset();

      expect(connection.get).toHaveBeenCalledTimes(1);
      expect(connection.quit).toHaveBeenCalledTimes(1);
      expect(connection.status).toEqual("end");
      expect(vi.mocked(setTimeout).mock.lastCall?.[2]?.signal?.aborted).toEqual(true);
    });

    it("should disconnect after a hook that still uses Redis when Redis is down", async () => {
      const connection = getConnection();
      connection.status = "reconnecting";

      await DITest.reset();

      expect(connection.get).toHaveBeenCalledTimes(1);
      expect(connection.quit).not.toHaveBeenCalled();
      expect(connection.status).toEqual("end");
    });

    it("should disconnect a connection that is still being opened", async () => {
      const connect = vi.spyOn(Redis.prototype, "connect").mockReturnValueOnce(new Promise(() => {}));
      void DITest.invoke(REDIS_CONNECTION);
      await vi.waitFor(() => expect(connect).toHaveBeenCalled());
      const connection = connect.mock.contexts[0] as Redis;
      connection.status = "connecting";

      await DITest.reset();

      expect(connection.status).toEqual("end");
    });

    it("should disconnect a connection that never reached Redis", async () => {
      const connect = vi.spyOn(Redis.prototype, "connect").mockRejectedValueOnce(new Error("Connection is closed."));

      await expect(createConnection({name: "direct"})).rejects.toThrow("Connection is closed.");

      expect((connect.mock.contexts[0] as Redis).status).toEqual("end");
    });

    it("should leave a connection that ioredis has given up", async () => {
      const connect = vi.spyOn(Redis.prototype, "connect").mockImplementationOnce(function (this: Redis) {
        this.status = "end";
        return Promise.reject(new Error("Connection is closed."));
      });

      await expect(createConnection({name: "direct"})).rejects.toThrow("Connection is closed.");

      expect((connect.mock.contexts[0] as Redis).disconnect).not.toHaveBeenCalled();
    });

    it("should quit every connection of the provider once", async () => {
      const connections = [DITest.get<Redis>(REDIS_CONNECTION), await DITest.invoke<Redis>(REDIS_CONNECTION)];

      await DITest.reset();

      connections.forEach((connection) => {
        expect(connection.quit).toHaveBeenCalledTimes(1);
        connection.status = "ready";
      });

      await DITest.create();
      await DITest.reset();

      connections.forEach((connection) => expect(connection.quit).toHaveBeenCalledTimes(1));
    });

    it("should quit a connection registered once the injector is loaded", async () => {
      const token = Symbol("late");
      const connection = await injector().invoke(registerConnectionProvider({token, name: "default"}));
      GlobalProviders.delete(token);

      await DITest.reset();

      expect(connection.quit).toHaveBeenCalledTimes(1);
    });

    it("should leave a connection made with createConnection() to its caller", async () => {
      const count = injector().getProviders().length;
      const connection = await createConnection({name: "direct"});

      expect(injector().getProviders()).toHaveLength(count);

      await DITest.reset();

      expect(connection.status).toEqual("ready");
    });

    it("should open several connections with map(createConnection)", async () => {
      const connections = await Promise.all([{name: "a"}, {name: "b"}].map(createConnection));

      expect(connections).toHaveLength(2);
    });

    it("should leave a connection given by a test", async () => {
      const connection = new Redis();
      await DITest.reset();
      await DITest.create({imports: [{token: REDIS_CONNECTION, use: connection}]});

      await DITest.reset();

      expect(connection.status).toEqual("ready");
    });

    it("should leave a connection that the app has quit", async () => {
      const connection = DITest.get<Redis>(REDIS_CONNECTION);
      const warn = vi.spyOn(logger(), "warn").mockReturnValue(undefined);
      onDestroy.mockImplementationOnce(() => connection.quit());
      // the status can still be "ready" when Redis has answered the quit of the app
      vi.mocked(connection.quit)
        .mockResolvedValueOnce("OK")
        .mockImplementationOnce(() => {
          connection.status = "end";
          return Promise.reject(new Error("Connection is closed."));
        });

      await DITest.reset();

      expect(warn).not.toHaveBeenCalled();
      expect(connection.disconnect).not.toHaveBeenCalled();
    });

    it("should send the commands of the current tick before quit", async () => {
      const connection = DITest.get<Redis>(REDIS_CONNECTION);
      const command = vi.fn();
      setImmediate(command);

      await DITest.reset();

      expect(command).toHaveBeenCalledBefore(vi.mocked(connection.quit));
    });

    it("should disconnect when Redis does not answer quit in 2 seconds", async () => {
      const connection = DITest.get<Redis>(REDIS_CONNECTION);
      const warn = vi.spyOn(logger(), "warn").mockReturnValue(undefined);
      vi.mocked(connection.quit).mockReturnValueOnce(new Promise(() => {}));
      vi.mocked(setTimeout).mockResolvedValueOnce(undefined);

      await DITest.reset();

      expect(setTimeout).toHaveBeenLastCalledWith(2000, undefined, expect.anything());
      expect(connection.disconnect).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith({event: "REDIS_CLOSE_ERROR", error: new Error("Redis did not answer quit")});
    });
  });
  describe("Cluster", () => {
    beforeEach(() =>
      DITest.create({
        ioredis: [
          {
            name: "default",
            cache: true,
            nodes: [],
            redisOptions: {},
            value: "value"
          } as any
        ],
        cache: {} as any
      })
    );
    afterEach(() => DITest.reset());

    it("should create redis connection", () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      const cacheSettings = configuration().get("cache");

      expect((connection as any).options).toMatchObject({
        clusterRetryStrategy: expect.any(Function),
        value: "value",
        lazyConnect: true,
        redisOptions: {
          reconnectOnError: expect.any(Function)
        }
      });
      expect((connection as any).nodes).toEqual([]);
      expect(cacheSettings.redisInstance).toEqual(connection);

      (connection as any).options.clusterRetryStrategy();
      (connection as any).options.redisOptions.reconnectOnError();
    });
  });
  describe("Sentinel", () => {
    beforeEach(() =>
      DITest.create({
        ioredis: [
          {
            name: "default",
            cache: true,
            sentinels: [],
            sentinelName: "sentinelName",
            redisOptions: {},
            value: "value"
          } as any
        ],
        cache: {} as any
      })
    );
    afterEach(() => DITest.reset());

    it("should create redis connection", () => {
      const connection = DITest.get<REDIS_CONNECTION>(REDIS_CONNECTION);
      const cacheSettings = configuration().get("cache");

      expect((connection as any).options).toMatchObject({
        value: "value",
        lazyConnect: true
      });
      expect((connection as any).options.sentinels).toEqual([]);
      expect((connection as any).options.name).toEqual("sentinelName");
      expect(cacheSettings.redisInstance).toEqual(connection);

      (connection as any).options.sentinelRetryStrategy();
    });
  });
  describe("Disabled connection", () => {
    beforeEach(() =>
      DITest.create({
        ioredis: [],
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
