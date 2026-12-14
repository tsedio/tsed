import {typeOf} from "./typeOf.js";

describe("typeOf()", () => {
  it("should return the class of an instance", () => {
    class A {}
    class B extends A {}

    expect(typeOf(new A())).toBe(A);
    expect(typeOf(new B())).toBe(B);
    expect(typeOf(new Date())).toBe(Date);
    expect(typeOf([])).toBe(Array);
  });

  it("should ignore the own constructor and prototype keys of a plain object", () => {
    expect(typeOf({constructor: "value"})).toBe(Object);
    expect(typeOf({constructor: class Fake {}})).toBe(Object);
    expect(typeOf({prototype: {}})).toBe(Object);
    expect(typeOf(JSON.parse('{"constructor": {"name": "x"}, "prototype": 1}'))).toBe(Object);
  });

  it("should return Object for an object without prototype", () => {
    expect(typeOf(Object.create(null))).toBe(Object);
  });

  it("should return the wrapper class of a primitive", () => {
    expect(typeOf("s")).toBe(String);
    expect(typeOf(1)).toBe(Number);
    expect(typeOf(true)).toBe(Boolean);
    expect(typeOf(1n)).toBe(BigInt);
    expect(typeOf(Symbol("s"))).toBe(Symbol);
  });

  it("should return a class as is", () => {
    class A {}

    expect(typeOf(A)).toBe(A);
  });

  it("should return Function for an arrow function", () => {
    expect(typeOf(() => {})).toBe(Function);
  });
});
