import {AdapterModel, Adapters, Indexed} from "@tsed/adapters";
import {Property, Required} from "@tsed/schema";
import {DITest} from "@tsed/di";
import {RedisAdapter} from "./RedisAdapter.js";
import {TestContainersRedis} from "../../tests/setup/TestContainersRedis.js";
import {deserialize} from "@tsed/json-mapper";
import {randomUUID} from "node:crypto";
import {registerConnectionProvider} from "@tsed/redis";

const REDIS_CONNECTION = Symbol.for("redis_connection");

registerConnectionProvider({
  token: REDIS_CONNECTION
});

class Client {
  @Property()
  _id: string;

  @Indexed()
  name: string;

  @Property()
  @Required()
  secret: string;
}

function createAdapterFixture<Model extends AdapterModel = Client>({
  collectionName = "client",
  model = Client
}: {collectionName?: string; model?: any} = {}) {
  const adapter = DITest.get<Adapters>(Adapters).invokeAdapter<Model>({
    collectionName,
    keyPrefix: `test:${randomUUID()}`,
    model,
    adapter: RedisAdapter,
    useHash: collectionName === "AuthorizationCode"
  }) as RedisAdapter<Model>;

  return {adapter};
}

describe("RedisAdapter", () => {
  beforeEach(() => {
    return DITest.create({
      redis: [
        {
          name: "default",
          url: TestContainersRedis.getUrl()
        }
      ]
    });
  });
  afterEach(() => DITest.reset());

  describe("create()", () => {
    it("should create a new instance", async () => {
      const {adapter} = await createAdapterFixture();

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base, new Date(Date.now() + 3000));

      expect(client).toBeInstanceOf(Client);
      expect(typeof client._id).toBe("string");
      expect(client.name).toBe(base.name);

      const keys = await adapter.db.keys("*");

      expect(keys).toContain(adapter.prefix(`client:${client._id}`));
      expect(keys).toContain(adapter.prefix(`$idx:client:${client._id}:name(${base.name})`));
    });
    it("should expire the item and its indexes in seconds", async () => {
      const {adapter} = await createAdapterFixture();

      const client = await adapter.create({name: "name", secret: "secret"}, new Date(Date.now() + 3600 * 1000));

      const ttl = await adapter.db.ttl(adapter.prefix(`client:${client._id}`));
      const idxTtl = await adapter.db.ttl(adapter.prefix(`$idx:client:${client._id}:name(name)`));

      expect(ttl).toBeGreaterThan(3590);
      expect(ttl).toBeLessThanOrEqual(3600);
      expect(idxTtl).toBeGreaterThan(3590);
      expect(idxTtl).toBeLessThanOrEqual(3600);
    });
    it("should not make the item permanent when expiresAt is now", async () => {
      const {adapter} = await createAdapterFixture();

      const client = await adapter.create({name: "name", secret: "secret"}, new Date());

      expect(await adapter.db.ttl(adapter.prefix(`client:${client._id}`))).not.toBe(-1);
      expect(await adapter.db.ttl(adapter.prefix(`$idx:client:${client._id}:name(name)`))).not.toBe(-1);
    });
  });
  describe("upsert()", () => {
    it("should upsert a new instance", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );
      const id = "uuid";

      const client = await adapter.upsert(id, base);
      const client2 = await adapter.upsert(id, base);

      expect(client).toBeInstanceOf(Client);
      expect(typeof client._id).toBe("string");
      expect(client._id).toBe(client2._id);
      expect(client.name).toBe(base.name);

      const keys = await adapter.db.keys("*");

      expect(keys).toContain(adapter.prefix(`client:${client._id}`));
      expect(keys).toContain(adapter.prefix(`$idx:client:${client._id}:name(${base.name})`));
    });
  });
  describe("findById()", () => {
    it("should find item by id (get)", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);
      const result = await adapter.findById(client._id);

      expect(result).toBeInstanceOf(Client);
      expect(result?._id).toBe(client._id);
      expect(result?.name).toBe(base.name);
    });
    it("should handle no item found by id (get)", async () => {
      const {adapter} = await createAdapterFixture({});

      const result = await adapter.findById("does not exist");

      expect(result).toBeFalsy();
    });
    it("should find item by id (hgetall)", async () => {
      const {adapter} = await createAdapterFixture<any>({
        collectionName: "AuthorizationCode",
        model: Object
      });

      const base = {
        key: "value"
      };

      const token = await adapter.create(base);
      const result = await adapter.findById(token._id);

      expect(result.key).toEqual(token.key);
    });
    it("should handle no item found by id (hgetall)", async () => {
      const {adapter} = await createAdapterFixture<any>({
        collectionName: "AuthorizationCode",
        model: Object
      });

      const result = await adapter.findById("does not exist");

      expect(result).toBeFalsy();
    });
  });
  describe("findOne()", () => {
    it("should find instance", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);

      const result = await adapter.findOne({
        name: base.name
      });

      expect(result).toBeInstanceOf(Client);
      expect(result?.name).toBe(base.name);
      expect(result?._id).toBe(client._id);
    });
    it("should find instance by id", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);

      const result = await adapter.findOne({
        _id: client._id,
        name: base.name
      });

      expect(result).toBeInstanceOf(Client);
      expect(result?._id).toBe(client._id);
      expect(result?.name).toBe(base.name);
    });
    it("should find a record matching multiple indexed props when another record shares one prop", async () => {
      class MultiIndexClient {
        @Property()
        _id: string;

        @Indexed()
        name: string;

        @Indexed()
        role: string;
      }

      const {adapter} = await createAdapterFixture<MultiIndexClient>({
        collectionName: "multi-index-client",
        model: MultiIndexClient
      });

      await adapter.create({name: "alice", role: "user"});
      const admin = await adapter.create({name: "alice", role: "admin"});

      const result = await adapter.findOne({
        name: "alice",
        role: "admin"
      });

      expect(result).toBeInstanceOf(MultiIndexClient);
      expect(result?._id).toBe(admin._id);
    });
    it("should not find data", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret",
        otherProp: "name"
      };

      await adapter.create(base);

      const result = await adapter.findOne({
        name: base.name,
        otherProp: base.otherProp
      });

      expect(result).toBeUndefined();
    });
    it("should not read glob characters of the value as a pattern", async () => {
      const {adapter} = await createAdapterFixture({});

      await adapter.create({name: "alice", secret: "secret"});

      for (const name of ["*", "a?ice", "[a-z]lice", "al\\ice"]) {
        expect(await adapter.findOne({name})).toBeUndefined();
        expect(await adapter.findAll({name})).toEqual([]);
      }
    });
    it("should find a value made of glob characters literally", async () => {
      const {adapter} = await createAdapterFixture({});

      await adapter.create({name: "alice", secret: "secret"});

      for (const name of ["*", "a?ice", "[a-z]lice", "al\\ice"]) {
        const {_id} = await adapter.create({name, secret: "secret"});

        expect(await adapter.findOne({name})).toMatchObject({_id, name});
        expect(await adapter.findAll({name})).toEqual([expect.objectContaining({_id, name})]);
      }
    });
  });
  describe("findAll()", () => {
    it("should find all data (one prop)", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);

      const result = await adapter.findAll({
        name: base.name
      });

      expect(result.length).toBeGreaterThan(0);
      expect(result.some((item) => item instanceof Client && item._id === client._id && item.name === base.name)).toBe(true);
    });
    it("should find all by id (one prop)", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);

      const result = await adapter.findAll({
        _id: client._id
      });

      expect(result[0]).toBeInstanceOf(Client);
      expect(result[0]?._id).toBe(client._id);
      expect(result[0]?.name).toBe(base.name);
    });
    it("should find all items", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret"
      };

      const client = await adapter.create(base);

      const result = await adapter.findAll({});

      expect(result.length).toBeGreaterThan(0);
      expect(result.some((item) => item instanceof Client && item._id === client._id && item.name === base.name)).toBe(true);
    });
    it("should not find data when predicate has an unknown prop", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = {
        name: "name",
        secret: "secret",
        otherProp: "name"
      };

      await adapter.create(base);

      const result = await adapter.findAll({
        name: base.name,
        otherProp: base.otherProp
      });

      expect(result).toEqual([]);
    });
  });
  describe("updateOne()", () => {
    it("should update one item and merge props (undefined props are filtered)", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const majItem = deserialize<Client>(
        {
          name: "name",
          secret: "secret2"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.updateOne(
        {
          name: base.name
        },
        majItem
      );

      expect(client).toBeInstanceOf(Client);
      expect(typeof client._id).toBe("string");
      expect(client._id).toBe(result?._id);
      expect(client.name).toBe(base.name);
      expect(client.secret).toBe("secret");
    });
    it("should stop matching the previous value of an updated indexed field", async () => {
      const {adapter} = await createAdapterFixture({});

      const {_id} = await adapter.create({name: "alice", secret: "secret"});
      await adapter.updateOne({name: "alice"}, {name: "bob"} as Client);

      expect(await adapter.findOne({name: "alice"})).toBeUndefined();
      expect(await adapter.findAll({name: "alice"})).toEqual([]);
      expect(await adapter.findOne({name: "bob"})).toMatchObject({_id, name: "bob", secret: "secret"});
    });
    it("should not update item", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.updateOne(
        {
          name: `${base.name}2`
        },
        base
      );

      expect(result).toBeUndefined();
      expect(client.name).toBe(base.name);
    });
  });
  describe("deleteOne()", () => {
    it("should remove one item", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.deleteOne({
        name: base.name
      });

      expect(client).toBeInstanceOf(Client);
      expect(typeof client._id).toBe("string");
      expect(client._id).toBe(result?._id);
      expect(client.name).toBe(base.name);
    });
    it("should not remove item", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.deleteOne({
        name: `${base.name}2`
      });

      expect(result).toBeUndefined();
      expect(client.name).toBe(base.name);
    });
  });
  describe("deleteById()", () => {
    it("should remove one item", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.deleteById(client._id);

      expect(client).toBeInstanceOf(Client);
      expect(typeof client._id).toBe("string");
      expect(client._id).toBe(result?._id);
      expect(client.name).toBe(base.name);
    });
  });
  describe("deleteMany()", () => {
    it("should remove items", async () => {
      const {adapter} = await createAdapterFixture({});

      const base = deserialize<Client>(
        {
          name: "name",
          secret: "secret"
        },
        {type: Client}
      );

      const client = await adapter.create(base);
      const result = await adapter.deleteMany({
        name: base.name
      });

      expect(result.length).toBeGreaterThan(0);
      expect(result.some((item) => item instanceof Client && item._id === client?._id && item.name === base.name)).toBe(true);
    });
  });
});
