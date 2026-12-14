import {DIContext, inject, injectable, injector, localsContainer, ProviderScope} from "../../common/index.js";
import {runInContext} from "../utils/asyncHookContext.js";

describe("inject() (browser)", () => {
  // the browser context does not survive a native await: inject() keeps the global locals container
  it("should resolve a REQUEST-scoped provider in the global locals, before and after an await", async () => {
    class B {}
    injectable(B).scope(ProviderScope.REQUEST);

    const ctx = new DIContext({id: "id", injector: injector(), logger: injector().logger, maxStackSize: 0});
    const [before, after] = await runInContext(ctx, async () => {
      const before = inject(B);
      await Promise.resolve();

      return [before, inject(B)];
    });

    expect(before).toBe(after);
    expect(localsContainer().get(B)).toBe(before);
    expect(ctx.container.has(B)).toBe(false);
  });
});
