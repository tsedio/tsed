import {isAssignable} from "./isAssignable.js";

describe("isAssignable()", () => {
  class Parent {
    get level() {
      return 1;
    }

    set level(value: number) {}

    get readOnly() {
      return "computed";
    }

    method() {}
  }

  class Child extends Parent {
    owner = "default";
  }

  Object.defineProperty(Parent.prototype, "version", {value: 1, writable: true});

  it("should accept an own key", () => {
    expect(isAssignable(new Child(), "owner")).toBe(true);
    expect(isAssignable(Object.assign(new Child(), {method: 1}), "method")).toBe(true);
  });
  it("should accept an unknown key", () => {
    expect(isAssignable(new Child(), "unknown")).toBe(true);
    expect(isAssignable({}, "unknown")).toBe(true);
  });
  it("should accept an inherited setter", () => {
    expect(isAssignable(new Child(), "level")).toBe(true);
  });
  it.each(["method", "readOnly", "version", "toString", "constructor", "__proto__"])("should refuse the inherited member %s", (key) => {
    expect(isAssignable(new Child(), key)).toBe(false);
  });
  it("should refuse an accessor overridden without setter", () => {
    class ReadOnly extends Parent {
      get level() {
        return 2;
      }
    }

    expect(isAssignable(new ReadOnly(), "level")).toBe(false);
  });
  it.each(["prototype", "constructor"])("should not be misled by an own %s key", (key) => {
    const instance = Object.assign(new Child(), {[key]: {}});

    expect(isAssignable(instance, "level")).toBe(true);
    expect(isAssignable(instance, "method")).toBe(false);
  });
  it("should accept the names of Object.prototype on an object without prototype", () => {
    expect(isAssignable(Object.create(null), "toString")).toBe(true);
  });
});
