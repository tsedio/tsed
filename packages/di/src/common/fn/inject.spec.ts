import {DITest} from "../../node/index.js";
import {Injectable} from "../decorators/injectable.js";
import {LocalsContainer} from "../domain/LocalsContainer.js";
import {ProviderScope} from "../domain/ProviderScope.js";
import {InjectorService} from "../services/InjectorService.js";
import {inject} from "./inject.js";
import {injectable} from "./injectable.js";
import {injector} from "./injector.js";
import {getConstructLocals, localsContainer} from "./localsContainer.js";

@Injectable()
class ProvidersList extends Map<string, string> {}

@Injectable()
class MyService {
  readonly providersList = inject(ProvidersList);

  getValue() {
    return this.providersList.get("key");
  }
}

describe("inject()", () => {
  beforeEach(() => DITest.create());
  afterEach(() => DITest.reset());

  it("should inject the expected provider", async () => {
    class Nested {}

    class Test {
      readonly injector = inject(InjectorService);
      readonly nested = inject(Nested);

      constructor() {
        expect(this.injector).toBeInstanceOf(InjectorService);
        expect(this.nested).not.toBeInstanceOf(Nested);
      }
    }

    await DITest.invoke(Test, [
      {
        token: Nested,
        use: {}
      }
    ]);
  });
  it("should rebuild all dependencies using invoke", async () => {
    const providersList = inject(ProvidersList);
    const myService = inject(MyService);
    providersList.set("key", "value");

    expect(inject(ProvidersList).get("key")).toEqual("value");
    expect(myService.getValue()).toEqual("value");

    const newMyService = await DITest.invoke(MyService, []);
    expect(newMyService.getValue()).toEqual(undefined);
    expect(myService.getValue()).toEqual("value");
  });
  describe("REQUEST scope", () => {
    it("should store a field-injected REQUEST provider in the locals of the constructing provider", () => {
      class B {}
      class A {
        b = inject(B);
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST);

      const l1 = new LocalsContainer();
      const l2 = new LocalsContainer();
      const a1 = injector().invoke<A>(A, {locals: l1});
      const a2 = injector().invoke<A>(A, {locals: l2});

      expect(a1.b).toBeInstanceOf(B);
      expect(a1.b).not.toBe(a2.b);
      expect(l1.get(B)).toBe(a1.b);
      expect(l2.get(B)).toBe(a2.b);
      expect(localsContainer().has(B)).toBe(false);
    });
    it("should store the field-injected deps of a constructor-injected provider in the caller's locals", () => {
      class Dep {}
      class B {
        dep = inject(Dep);
      }
      class A {
        constructor(public b: B) {}
      }
      injectable(Dep).scope(ProviderScope.REQUEST);
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST).deps([B]);

      const l1 = new LocalsContainer();
      const a1 = injector().invoke<A>(A, {locals: l1});

      expect(l1.get(Dep)).toBe(a1.b.dep);
      expect(localsContainer().has(Dep)).toBe(false);
    });
    it("should call $onDestroy of a field-injected REQUEST provider when its locals are destroyed", async () => {
      const destroyed: unknown[] = [];

      class B {
        $onDestroy() {
          destroyed.push(this);
        }
      }
      class A {
        b = inject(B);
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST);

      const l1 = new LocalsContainer();
      const a1 = injector().invoke<A>(A, {locals: l1});

      await l1.destroy();

      expect(destroyed).toEqual([a1.b]);
    });
    it("should fall back to the global locals after a construct that throws", () => {
      class B {}
      class Boom {
        b = inject(B);
        fail = (() => {
          throw new Error("boom");
        })();
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(Boom).scope(ProviderScope.REQUEST);

      const l1 = new LocalsContainer();

      expect(() => injector().invoke(Boom, {locals: l1})).toThrow();
      expect(getConstructLocals()).toBeUndefined();

      const b = inject(B);

      expect(localsContainer().get(B)).toBe(b);
      expect(l1.get(B)).not.toBe(b);
    });
    it("should keep the global locals for a provider invoked without locals", () => {
      class X {}
      class K {
        x = inject(X);
      }
      injectable(X).scope(ProviderScope.REQUEST);
      injectable(K).scope(ProviderScope.REQUEST);

      const mock = {mocked: true};
      localsContainer({providers: [{token: X, use: mock}]});

      expect(injector().invoke<K>(K).x).toBe(mock);
    });
    it("should keep the global locals for the dependencies of a provider invoked without locals", () => {
      class X {}
      class B {
        x = inject(X);
      }
      class A {
        constructor(public b: B) {}
      }
      injectable(X).scope(ProviderScope.REQUEST);
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST).deps([B]);

      const mock = {mocked: true};
      localsContainer({providers: [{token: X, use: mock}]});

      expect(injector().invoke<A>(A).b.x).toBe(mock);
    });
    it("should keep the global locals for an async factory dependency of a provider invoked without locals", async () => {
      class X {}
      injectable(X).scope(ProviderScope.REQUEST);
      const DEP = injectable(Symbol("dep"))
        .scope(ProviderScope.REQUEST)
        .asyncFactory(async () => ({x: inject(X)}))
        .token();
      const ROOT = injectable(Symbol("root"))
        .scope(ProviderScope.REQUEST)
        .deps([DEP])
        .asyncFactory(async (dep: {x: X}) => dep)
        .token();

      const mock = {mocked: true};
      localsContainer({providers: [{token: X, use: mock}]});

      expect((await injector().invoke<{x: X}>(ROOT)).x).toBe(mock);
    });
    it("should store a REQUEST provider injected in an async factory in the caller's locals", async () => {
      class B {}
      injectable(B).scope(ProviderScope.REQUEST);
      const TOKEN = injectable(Symbol("async"))
        .scope(ProviderScope.REQUEST)
        .asyncFactory(async () => ({b: inject(B)}))
        .token();

      const l1 = new LocalsContainer();
      const instance = await injector().invoke<{b: B}>(TOKEN, {locals: l1});

      expect(l1.get(B)).toBe(instance.b);
      expect(localsContainer().has(B)).toBe(false);
    });
  });
  describe("typings", () => {
    it("should infer instance type (class)", () => {
      const instance = inject(ProvidersList);

      type Instance = typeof instance;

      expectTypeOf<Instance>().toEqualTypeOf<ProvidersList>();
    });

    it("should infer instance type (factory)", () => {
      const token = injectable(Symbol.for("provider"))
        .factory(() => {
          return {
            hello: "world"
          };
        })
        .token();

      const instance = inject(token);

      type Instance = typeof instance;

      expectTypeOf<Instance>().toEqualTypeOf<{hello: string}>();
    });

    it("should infer instance type (async factory)", () => {
      const token = injectable(Symbol.for("provider"))
        .asyncFactory(async () => {
          return {
            hello: "world"
          };
        })
        .token();

      const instance = inject(token);

      type Instance = typeof instance;

      expectTypeOf<Instance>().toEqualTypeOf<{hello: string}>();
    });
  });
});
