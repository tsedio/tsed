import {isEnumerable} from "./isEnumerable.js";

describe("isEnumerable", () => {
  it("should return true for an own property shadowing a prototype member", () => {
    expect(isEnumerable({toString: 1}, "toString")).toBe(true);
    expect(isEnumerable({hasOwnProperty: 1}, "hasOwnProperty")).toBe(true);
  });

  it("should return true for an own property when an own constructor key is present", () => {
    expect(isEnumerable({constructor: "x", length: 3}, "length")).toBe(true);
  });

  it("should return true for a class field on an instance", () => {
    class Model {
      name = "name";
    }

    expect(isEnumerable(new Model(), "name")).toBe(true);
  });

  it("should return false for a class getter", () => {
    class Model {
      get name() {
        return "name";
      }
    }

    expect(isEnumerable(new Model(), "name")).toBe(false);
  });

  it("should return false for an inherited prototype member", () => {
    expect(isEnumerable({}, "toString")).toBe(false);
  });

  it.each(["prototype", "constructor"])("should read an inherited enumerable accessor when an own %s key is present", (key) => {
    class Model {
      get name() {
        return "name";
      }
    }

    Object.defineProperty(Model.prototype, "name", {enumerable: true});

    expect(isEnumerable(new Model(), "name")).toBe(true);
    expect(isEnumerable(Object.assign(new Model(), {[key]: {}}), "name")).toBe(true);
  });
});
