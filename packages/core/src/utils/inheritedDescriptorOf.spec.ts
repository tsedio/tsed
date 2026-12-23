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
  it("should return undefined for an unknown key", () => {
    expect(inheritedDescriptorOf(new Child(), "unknown")).toBeUndefined();
  });
  it("should ignore the members of Object.prototype", () => {
    expect(inheritedDescriptorOf(new Child(), "__proto__")).toBeUndefined();
  });
});
