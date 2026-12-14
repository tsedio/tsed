import {DITest, runInContext} from "../../node/index.js";
import {Injectable} from "../decorators/injectable.js";
import {DIContext} from "../domain/DIContext.js";
import {ProviderScope} from "../domain/ProviderScope.js";
import {InjectorService} from "../services/InjectorService.js";
import {inject} from "./inject.js";
import {injectable} from "./injectable.js";
import {injector} from "./injector.js";
import {injectMany} from "./injectMany.js";
import {localsContainer} from "./localsContainer.js";

function createContext() {
  return new DIContext({id: "id", injector: injector(), logger: injector().logger, maxStackSize: 0});
}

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
    it("should give one field-injected REQUEST provider per context and destroy it with the context", async () => {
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

      const ctx1 = createContext();
      const ctx2 = createContext();
      const a1 = await runInContext(ctx1, () => inject(A));
      const a2 = await runInContext(ctx2, () => inject(A));

      expect(a1.b).toBeInstanceOf(B);
      expect(a1.b).not.toBe(a2.b);
      expect(ctx1.container.get(B)).toBe(a1.b);
      expect(ctx2.container.get(B)).toBe(a2.b);
      expect(localsContainer().has(B)).toBe(false);

      await ctx1.destroy();

      expect(destroyed).toEqual([a1.b]);
    });
    it("should give the REQUEST provider of the context to inject() called in a singleton method", async () => {
      class B {}
      class S {
        getB() {
          return inject(B);
        }
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(S);

      const s = inject(S);
      const ctx1 = createContext();
      const ctx2 = createContext();
      const b1 = await runInContext(ctx1, () => s.getB());
      const b2 = await runInContext(ctx2, () => s.getB());

      expect(b1).not.toBe(b2);
      expect(ctx1.container.get(B)).toBe(b1);
      await expect(runInContext(ctx1, () => s.getB())).resolves.toBe(b1);
    });
    it("should give the same REQUEST provider before and after an await in an async factory", async () => {
      class B {}
      injectable(B).scope(ProviderScope.REQUEST);
      const TOKEN = injectable(Symbol("async"))
        .scope(ProviderScope.REQUEST)
        .asyncFactory(async () => {
          const before = inject(B);
          await new Promise((resolve) => setTimeout(resolve, 1));
          return {before, after: inject(B)};
        })
        .token();

      const ctx = createContext();
      const {before, after} = await runInContext(ctx, () => inject(TOKEN));

      expect(before).toBe(after);
      expect(ctx.container.get(B)).toBe(before);
    });
    it("should give the REQUEST providers of the context to injectMany()", async () => {
      const TYPE = Symbol("type");
      class B {}
      injectable(B).type(TYPE).scope(ProviderScope.REQUEST);

      const ctx = createContext();
      const [b] = await runInContext(ctx, () => injectMany<B>(TYPE));

      expect(ctx.container.get(B)).toBe(b);
      expect(localsContainer().has(B)).toBe(false);
    });
    it("should prefer a localsContainer() mock inside a context", async () => {
      class B {}
      class A {
        b = inject(B);
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST);

      const mock = {mocked: true};
      localsContainer({providers: [{token: B, use: mock}]});

      const ctx = createContext();

      expect(await runInContext(ctx, () => inject(B))).toBe(mock);
      expect((await runInContext(ctx, () => inject(A))).b).toBe(mock);
    });
    it("should give a localsContainer() mock to the constructor dependencies resolved inside a context", async () => {
      class B {}
      class A {
        constructor(public b: B) {}
      }
      injectable(B).scope(ProviderScope.REQUEST);
      injectable(A).scope(ProviderScope.REQUEST).deps([B]);

      const mock = {mocked: true};
      localsContainer({providers: [{token: B, use: mock}]});

      const ctx = createContext();
      const a = await runInContext(ctx, () => inject(A));

      expect(a.b).toBe(mock);
      expect(ctx.container.get(A)).toBe(a);
    });
    it("should use the global locals outside any context", () => {
      class B {}
      injectable(B).scope(ProviderScope.REQUEST);

      const b = inject(B);

      expect(inject(B)).toBe(b);
      expect(localsContainer().get(B)).toBe(b);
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
