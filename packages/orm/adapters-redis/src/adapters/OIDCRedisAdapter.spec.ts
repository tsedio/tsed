import {RedisConnection, registerConnectionProvider} from "@tsed/redis";
import {Adapters} from "@tsed/adapters";
import {DITest} from "@tsed/di";
import {OIDCRedisAdapter} from "./OIDCRedisAdapter.js";
import {TestContainersRedis} from "../../tests/setup/TestContainersRedis.js";
import moment from "moment";
import {randomUUID} from "node:crypto";

const REDIS_CONNECTION = Symbol.for("redis_connection");
let TEST_PREFIX = "";

registerConnectionProvider({
  token: REDIS_CONNECTION
});

function createAdapterFixture(collectionName: string) {
  const adapter = DITest.get<Adapters>(Adapters).invokeAdapter({
    collectionName,
    keyPrefix: TEST_PREFIX,
    model: Object,
    adapter: OIDCRedisAdapter
  }) as OIDCRedisAdapter<any>;

  const redis = DITest.get<RedisConnection>(REDIS_CONNECTION);

  return {adapter, redis};
}

async function createInitialDBFixture() {
  const {adapter} = await createAdapterFixture("AccessToken");

  const payload = {
    grantId: "grantId",
    userCode: "userCode",
    uid: "uid",
    _id: "id"
  };

  await adapter.upsert("id", payload);

  return adapter;
}

describe("OIDCIORedisAdapter", () => {
  beforeEach(async () => {
    TEST_PREFIX = `test:${randomUUID()}`;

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

  describe("onInsert()", () => {
    it("should test if the table is grantable and add index for grantId and the current payload", async () => {
      const {adapter, redis} = await createAdapterFixture("AccessToken");

      const payload = {
        grantId: "grantId",
        userCode: "userCode",
        uid: "uid",
        _id: "id"
      };

      await adapter.upsert("id", payload);

      const keys = await redis.keys(`${TEST_PREFIX}:$oidc:*`);

      expect(await (redis as any).lRange(adapter.prefix(`$oidc:grant:grantId`), 0, -1)).toEqual([adapter.prefix(`AccessToken:id`)]);
      expect(keys.sort()).toEqual([
        adapter.prefix(`$oidc:grant:grantId`),
        adapter.prefix(`$oidc:uid:uid`),
        adapter.prefix(`$oidc:userCode:userCode`)
      ]);
    });
    it("should set the expiration ttl", async () => {
      const {adapter, redis} = await createAdapterFixture("AccessToken");

      const payload = {
        grantId: "grantId",
        userCode: "userCode",
        uid: "uid",
        _id: "id"
      };

      await adapter.upsert("id", payload, moment().add(1, "hour").toDate());

      for (const key of ["AccessToken:id", "$oidc:grant:grantId", "$oidc:userCode:userCode", "$oidc:uid:uid"]) {
        const ttl = await redis.ttl(adapter.prefix(key));

        expect(ttl).toBeGreaterThan(3590);
        expect(ttl).toBeLessThanOrEqual(3600);
      }
    });
    it("should refresh the grant expiration when it equals the remaining ttl", async () => {
      const {adapter, redis} = await createAdapterFixture("AccessToken");
      const grantKey = adapter.prefix(`$oidc:grant:grantId`);

      await (redis as any).rPush(grantKey, "token");
      await redis.expire(grantKey, 1);

      const multi = redis.multi();
      vi.spyOn(multi, "expire");

      await adapter.onInsert(multi, {_id: "id", grantId: "grantId"}, 1);

      expect(multi.expire).toHaveBeenCalledWith(grantKey, 1);
    });
    it("should create grant indexes if the payload type isn't grantable", async () => {
      const {adapter, redis} = await createAdapterFixture("Other");

      const payload = {
        grantId: "grantId",
        userCode: "userCode",
        uid: "uid",
        _id: "id"
      };

      await adapter.upsert("id", payload);

      const keys = await redis.keys(`${TEST_PREFIX}:$oidc:*`);

      expect(keys.sort()).toEqual([adapter.prefix(`$oidc:uid:uid`), adapter.prefix(`$oidc:userCode:userCode`)]);
    });
  });

  describe("findByUid()", () => {
    it("should retrieve the payload by his uid", async () => {
      const adapter = await createInitialDBFixture();

      const result = await adapter.findByUid("uid");

      expect(result).toEqual({
        _id: "id",
        grantId: "grantId",
        uid: "uid",
        userCode: "userCode"
      });
    });
    it("should not retrieve the payload by his uid", async () => {
      const adapter = await createInitialDBFixture();

      const result = await adapter.findByUid("wrong");

      expect(result).toEqual(null);
    });
  });

  describe("findByUserCode()", () => {
    it("should retrieve the payload by his userCode", async () => {
      const adapter = await createInitialDBFixture();

      const result = await adapter.findByUserCode("userCode");

      expect(result).toEqual({
        _id: "id",
        grantId: "grantId",
        uid: "uid",
        userCode: "userCode"
      });
    });

    it("should not retrieve the payload by his userCode", async () => {
      const adapter = await createInitialDBFixture();

      const result = await adapter.findByUserCode("wrong");

      expect(result).toEqual(null);
    });
  });

  describe("destroy()", () => {
    it("should retrieve the payload by his userCode", async () => {
      const adapter = await createInitialDBFixture();

      await adapter.destroy("id");

      const result = await adapter.findById("id");

      expect(result).toEqual(undefined);
    });
  });

  describe("revokeGrantId()", () => {
    it("should retrieve the payload by his userCode", async () => {
      const adapter = await createInitialDBFixture();

      const keys = await (adapter.db as any).lRange(adapter.prefix(`$oidc:grant:grantId`), 0, -1);

      expect(keys).toEqual([adapter.prefix(`AccessToken:id`)]);

      expect(await adapter.findById("id")).toEqual({
        _id: "id",
        grantId: "grantId",
        uid: "uid",
        userCode: "userCode"
      });
      expect(await (adapter.db as any).lRange(adapter.prefix(`$oidc:grant:grantId`), 0, -1)).toEqual([adapter.prefix(`AccessToken:id`)]);

      await adapter.revokeByGrantId("grantId");

      expect(await adapter.findById("id")).toEqual(undefined);
      expect(await (adapter.db as any).lRange(adapter.prefix(`$oidc:grant:grantId`), 0, -1)).toEqual([]);
    });
  });

  describe("consumes()", () => {
    it("should set a consume flag in redis", async () => {
      const {adapter} = await createAdapterFixture("AuthorizationCode");

      await adapter.consume("codeId");

      const result = await (adapter.db as any).hGet(adapter.prefix(`AuthorizationCode:codeId`), "consumed");

      expect(!isNaN(Number(result))).toBe(true);
    });
  });
});
