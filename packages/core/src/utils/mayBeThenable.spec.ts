import {mayBeThenable} from "./mayBeThenable.js";

describe("mayBeThenable()", () => {
  it("should accept objects and functions", () => {
    expect(mayBeThenable(Promise.resolve())).toBe(true);
    expect(mayBeThenable({then: () => {}})).toBe(true);
    expect(mayBeThenable({})).toBe(true);
    expect(mayBeThenable([])).toBe(true);
    expect(mayBeThenable(() => {})).toBe(true);
    expect(mayBeThenable(new Proxy({}, {}))).toBe(true);
  });

  it("should reject null, undefined and primitives", () => {
    expect(mayBeThenable(null)).toBe(false);
    expect(mayBeThenable(undefined)).toBe(false);
    expect(mayBeThenable(1)).toBe(false);
    expect(mayBeThenable("then")).toBe(false);
    expect(mayBeThenable(true)).toBe(false);
    expect(mayBeThenable(Symbol("then"))).toBe(false);
    expect(mayBeThenable(1n)).toBe(false);
  });

  it("should not read the then property", () => {
    const value = Object.defineProperty({}, "then", {
      get() {
        throw new Error("read");
      }
    });

    expect(mayBeThenable(value)).toBe(true);
  });
});
