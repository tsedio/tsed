import {DIConfiguration} from "./DIConfiguration.js";
import {Env} from "@tsed/core";

describe("DIConfiguration", () => {
  describe("version()", () => {
    it("should get version", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      configuration.version = "1.0.0";
      expect(configuration.version).toEqual("1.0.0");
    });
  });
  describe("env()", () => {
    it("should get env", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      configuration.env = Env.DEV;
      expect(configuration.env).toEqual(Env.DEV);
    });
  });
  describe("debug()", () => {
    it("should return debug", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      configuration.debug = true;
      expect(configuration.debug).toEqual(true);

      configuration.debug = false;
      expect(configuration.debug).toEqual(false);
    });
  });
  describe("forEach()", () => {
    it("should return all key, value", () => {
      // GIVEN
      const configuration = new DIConfiguration();
      const obj: any = {};
      configuration.forEach((value, key) => {
        obj[key] = value;
      });
      expect(obj).toEqual({
        imports: [],
        lazyProviders: false,
        logger: {},
        mount: {},
        routes: []
      });
    });
  });
  describe("imports()", () => {
    it("should get imports", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      configuration.imports = [];
      expect(configuration.imports).toEqual([]);
    });
  });
  describe("lazyProviders()", () => {
    it("should default to false and allow enabling lazy providers", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      // THEN
      expect(configuration.lazyProviders).toBe(false);

      // WHEN
      configuration.lazyProviders = true;

      // THEN
      expect(configuration.lazyProviders).toBe(true);
    });
  });
  describe("mount()", () => {
    it("should get mount", () => {
      // GIVEN
      const configuration = new DIConfiguration();

      configuration.mount = {};
      expect(configuration.mount).toEqual({});
    });
  });
  describe("set()", () => {
    it.each(["map", "default", "get", "set", "forEach"])("should keep the '%s' member when a key has the same name", (key) => {
      const configuration: any = new DIConfiguration();
      const member = configuration[key];

      configuration.set({[key]: {test: "value"}, other: "other"});

      expect(configuration[key]).toBe(member);
      expect(configuration.get("other")).toEqual("other");
      expect(configuration.get("routes")).toEqual([]);
    });
    it("should store a key named like a member", () => {
      const configuration = new DIConfiguration();

      configuration.set("map", {test: "value"});

      expect(configuration.get("map.test")).toEqual("value");
    });
    it("should delegate to the accessors", () => {
      const configuration = new DIConfiguration();

      configuration.set("debug", true);

      expect(configuration.logger.level).toEqual("debug");
      expect(configuration.get("debug")).toBeUndefined();
    });
    it("should delegate to the accessors inherited by an unnamed class", () => {
      const configuration = new (class extends DIConfiguration {})();

      configuration.set("debug", true);

      expect(configuration.logger.level).toEqual("debug");
    });
  });
  describe("decorate()", () => {
    it("should decorate configuration with new method", () => {
      // GIVEN
      const configuration = new DIConfiguration();
      const method = () => "test";

      // WHEN
      configuration.decorate("testMethod", method);

      // THEN
      expect((configuration as any)["testMethod"]).toEqual(method);
    });

    it("should allow accessing decorated method", () => {
      // GIVEN
      const configuration = new DIConfiguration();
      const expected = "result";
      const method = () => expected;

      // WHEN
      configuration.decorate("customMethod", method);
      const result = (configuration as any)["customMethod"]();

      // THEN
      expect(result).toEqual(expected);
    });
  });
});
