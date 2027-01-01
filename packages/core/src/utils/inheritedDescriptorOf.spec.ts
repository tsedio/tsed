import {inheritedDescriptorOf} from "./inheritedDescriptorOf.js";

describe("inheritedDescriptorOf()", () => {
  class Parent {
    get name() {
      return "name";
    }

    set name(name: string) {}

    method() {}
  }

  class Child extends Parent {}

  it("should return the descriptor of an inherited accessor", () => {
    expect(inheritedDescriptorOf(Child, "name")?.set).toBeInstanceOf(Function);
    expect(inheritedDescriptorOf(new Child(), "name")?.set).toBeInstanceOf(Function);
  });
  it("should return the descriptor of an inherited method", () => {
    expect(inheritedDescriptorOf(new Child(), "method")?.value).toBe(Parent.prototype.method);
    expect(inheritedDescriptorOf(new Child(), "method")?.set).toBeUndefined();
  });
  it("should return the descriptor of the closest class", () => {
    class ReadOnly extends Parent {
      get name() {
        return "other";
      }
    }

    expect(inheritedDescriptorOf(new ReadOnly(), "name")?.get?.call(null)).toEqual("other");
    expect(inheritedDescriptorOf(new ReadOnly(), "name")?.set).toBeUndefined();
  });
  it("should return the descriptor inherited by an unnamed class", () => {
    expect(inheritedDescriptorOf(new (class extends Parent {})(), "name")?.set).toBeInstanceOf(Function);
  });
  it("should return undefined for an unknown key", () => {
    expect(inheritedDescriptorOf(new Child(), "unknown")).toBeUndefined();
  });
  it("should ignore the members of Object.prototype", () => {
    expect(inheritedDescriptorOf(new Child(), "__proto__")).toBeUndefined();
  });
  it.each(["prototype", "constructor"])("should ignore an own %s key of the instance", (key) => {
    const instance = Object.assign(new Child(), {[key]: {}});

    expect(inheritedDescriptorOf(instance, "name")?.set).toBeInstanceOf(Function);
    expect(inheritedDescriptorOf(instance, "method")?.value).toBe(Parent.prototype.method);
  });
  it("should read the own members of a class prototype", () => {
    expect(inheritedDescriptorOf(Parent.prototype, "method")?.value).toBe(Parent.prototype.method);
    expect(inheritedDescriptorOf(Child.prototype, "method")?.value).toBe(Parent.prototype.method);
  });
  it("should return undefined for an object without prototype", () => {
    expect(inheritedDescriptorOf(Object.create(null), "name")).toBeUndefined();
  });
});
